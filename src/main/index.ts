import { app, BrowserWindow, Menu, Tray, clipboard, dialog, globalShortcut, ipcMain, nativeImage, powerMonitor, screen, shell } from 'electron'
import { join } from 'path'
import { appendFileSync, mkdirSync, writeFileSync } from 'fs'
import iconPath from '../../build/icon.png?asset'
import { flushSettings, loadSettings, saveSettings } from './settings'
import { LINKS, isLinkReady } from '../shared/links'
import { SAMPLE_GIFT_IMAGE } from '../shared/obs'
import { onBatch, onStatus } from './bus'
import { Sources } from './sources'
import { LiveFeed } from './liveFeed'
import { WebServer, newShortToken, newToken } from './webServer'
import { Updater } from './updater'
import type { ChatItem, FeedRow, Platform, Settings } from '../shared/types'

/* ---------- Log startup & error ---------- */
// File ada di folder data aplikasi (Windows: %APPDATA%\live-comment-overlay).
// startup.log = jejak tahap start (ditimpa tiap kali aplikasi dibuka); error.log = error yang tertangkap.
let bootStarted = false
function bootLog(msg: string): void {
  try {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    const line = `[${new Date().toISOString()}] ${msg}\n`
    if (!bootStarted) {
      bootStarted = true
      writeFileSync(join(dir, 'startup.log'), line)
    } else appendFileSync(join(dir, 'startup.log'), line)
  } catch {
    /* log tidak boleh membuat aplikasi gagal */
  }
}

function logError(where: string, err: unknown): void {
  try {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    const text = err instanceof Error ? (err.stack ?? err.message) : String(err)
    appendFileSync(join(dir, 'error.log'), `[${new Date().toISOString()}] ${where}: ${text}\n`)
  } catch {
    /* abaikan */
  }
}

function fatal(where: string, err: unknown): void {
  logError(where, err)
  try {
    dialog.showErrorBox('Live Comment Overlay gagal dibuka', `${where}\n\n${String((err as Error)?.message ?? err)}`)
  } catch {
    /* abaikan */
  }
  app.quit()
}

bootLog(`main dimuat | v${app.getVersion()} | packaged=${app.isPackaged} | electron ${process.versions.electron}`)

let uncaughtShown = false
process.on('uncaughtException', (e) => {
  logError('uncaughtException', e)
  if (uncaughtShown) return
  uncaughtShown = true
  try {
    dialog.showErrorBox('Live Comment Overlay: error tak terduga', String((e as Error)?.message ?? e))
  } catch {
    /* abaikan */
  }
})
process.on('unhandledRejection', (e) => logError('unhandledRejection', e))

// Harus dipanggil sebelum app ready
const initial = loadSettings()
if (initial.disableGpu) app.disableHardwareAcceleration()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  // Jangan keluar diam-diam: beri tahu pengguna bahwa instance lain sudah berjalan
  bootLog('instance lain sudah berjalan, keluar')
  app.whenReady().then(() => {
    dialog.showMessageBoxSync({
      type: 'info',
      title: 'Live Comment Overlay',
      message: 'Aplikasi sudah berjalan.',
      detail:
        'Cari ikon di tray (dekat jam), atau tekan Ctrl+Shift+O untuk menampilkan overlay. ' +
        'Jika tidak terlihat, akhiri proses Live Comment Overlay di Task Manager lalu buka lagi.'
    })
    app.quit()
  })
}

let win: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
const sources = new Sources()
const feed = new LiveFeed(() => loadSettings().sources)
const toWindow = (channel: string, data: unknown): void => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data)
}
onBatch((b) => toWindow('live:batch', { ...b, no: feed.no(b.source) }))
onStatus((s) => toWindow('live:status', s))
feed.subscribe((name) => {
  if (name === 'pin') toWindow('live:pin', feed.pin && { ...feed.pin, id: feed.pin.cid })
})
const overlay = new WebServer(feed, {
  scope: 'local',
  port: 38457,
  path: '/overlay',
  page: 'overlay',
  version: app.getVersion(),
  token: () => loadSettings().overlayToken ?? '',
  extra: () => ({ config: loadSettings().obs })
})
const dock = new WebServer(feed, {
  scope: 'local',
  port: 38468,
  path: '/dock',
  page: 'dock',
  version: app.getVersion(),
  token: () => loadSettings().dockToken ?? '',
  pin: (id) => feed.pinRow(id)
})
const mobile = new WebServer(feed, {
  scope: 'lan',
  port: 38480,
  path: '/',
  page: 'mobile',
  version: app.getVersion(),
  token: () => loadSettings().mobileToken ?? ''
})
const updater = new Updater((s) => toWindow('update:state', s))

const BG = { dark: '#15171c', light: '#f3f5f9' } as const

/** Kode alamat dibuat sekali lalu disimpan, jadi alamat di OBS dan HP tetap sama setelah aplikasi dibuka ulang */
function ensureTokens(): void {
  const s = loadSettings()
  if (!s.overlayToken) saveSettings({ overlayToken: newToken() })
  if (!s.dockToken) saveSettings({ dockToken: newToken() })
  if (!s.mobileToken) saveSettings({ mobileToken: newShortToken() })
}

/** Komentar contoh untuk melihat hasil pengaturan langsung di OBS */
function sampleRows(): FeedRow[] {
  const base = { platform: 'tiktok' as const, t: Date.now() }
  return [
    { ...base, id: feed.nextId(), kind: 'chat', nick: 'Rani', user: 'contoh1', text: 'Halo kak, semangat live-nya!', level: 12, team: 8 },
    { ...base, id: feed.nextId(), kind: 'gift', nick: 'Bagas', user: 'contoh2', text: 'mengirim Rose', count: 5, image: SAMPLE_GIFT_IMAGE },
    { ...base, id: feed.nextId(), kind: 'follow', nick: 'Yoga', user: 'contoh4', text: '' },
    { ...base, id: feed.nextId(), kind: 'share', nick: 'Nadia', user: 'contoh5', text: '' },
    { ...base, id: feed.nextId(), kind: 'chat', nick: 'Dewi Lestari', user: 'contoh3', text: 'Ini contoh komentar yang lebih panjang untuk melihat batas lebar bubble dan cara teksnya turun ke baris berikutnya.', level: 27 }
  ]
}

function boundsVisible(b: NonNullable<Settings['bounds']>): boolean {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea
    return b.x + 60 < a.x + a.width && b.x + b.width - 60 > a.x && b.y + 20 < a.y + a.height && b.y + 40 > a.y
  })
}

function applyClickThrough(on: boolean): void {
  if (!win) return
  win.setIgnoreMouseEvents(on, { forward: true })
  saveSettings({ clickThrough: on })
  win.webContents.send('overlay:clickthrough', on)
  rebuildTrayTooltip()
}

function toggleVisible(): void {
  if (!win) return
  if (win.isVisible()) win.hide()
  else win.showInactive()
}

function createWindow(): void {
  const s = loadSettings()
  const b = s.bounds && boundsVisible(s.bounds) ? s.bounds : undefined

  win = new BrowserWindow({
    width: b?.width ?? 400,
    height: b?.height ?? 640,
    x: b?.x,
    y: b?.y,
    minWidth: 260,
    minHeight: 180,
    show: false,
    frame: false,
    // Tidak transparan: lebih ringan di GPU lemah dan tetap bisa di-resize di Windows.
    // Transparansi diatur lewat slider opacity (win.setOpacity).
    transparent: false,
    backgroundColor: BG[s.theme],
    hasShadow: false,
    resizable: true,
    alwaysOnTop: true,
    icon: nativeImage.createFromPath(iconPath),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  })

  win.setMenuBarVisibility(false)
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setOpacity(s.opacity)

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  win.once('ready-to-show', () => {
    bootLog('ready-to-show: jendela ditampilkan')
    win?.showInactive()
  })
  win.webContents.on('render-process-gone', (_e, d) => logError('render-process-gone', JSON.stringify(d)))
  win.webContents.on('did-fail-load', (_e, code, desc, url) => logError('did-fail-load', `${code} ${desc} ${url}`))

  let t: NodeJS.Timeout | null = null
  const persistBounds = () => {
    if (t) clearTimeout(t)
    t = setTimeout(() => {
      if (win && !win.isDestroyed() && !win.isMinimized()) saveSettings({ bounds: win.getBounds() })
    }, 500)
  }
  win.on('resize', persistBounds)
  win.on('move', persistBounds)
  win.on('closed', () => (win = null))

  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

function memoryMB(): number {
  const kb = app.getAppMetrics().reduce((sum, m) => sum + (m.memory?.workingSetSize ?? 0), 0)
  return Math.round(kb / 1024)
}

function trayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: win?.isVisible() ? 'Sembunyikan overlay' : 'Tampilkan overlay', click: toggleVisible },
    {
      label: 'Click-through (Ctrl+Shift+C)',
      type: 'checkbox',
      checked: loadSettings().clickThrough,
      click: (item) => applyClickThrough(item.checked)
    },
    { type: 'separator' },
    { label: `Memori aplikasi: ${memoryMB()} MB`, enabled: false },
    { type: 'separator' },
    { label: 'Keluar', click: () => app.quit() }
  ])
}

function rebuildTrayTooltip(): void {
  tray?.setToolTip(
    loadSettings().clickThrough ? 'Live Comment Overlay (click-through aktif)' : 'Live Comment Overlay'
  )
}

function createTray(): void {
  const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  tray = new Tray(img)
  rebuildTrayTooltip()
  tray.on('click', toggleVisible)
  tray.on('right-click', () => tray?.popUpContextMenu(trayMenu()))
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => loadSettings())

  ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
    const next = saveSettings(patch ?? {})
    if (patch && 'opacity' in patch) win?.setOpacity(next.opacity)
    if (patch && 'clickThrough' in patch) applyClickThrough(next.clickThrough)
    if (patch && 'theme' in patch) win?.setBackgroundColor(BG[next.theme])
    if (patch && 'obs' in patch) feed.emit('config', next.obs)
    if (patch && 'overlayEnabled' in patch) await overlay.apply(next.overlayEnabled)
    if (patch && 'dockEnabled' in patch) await dock.apply(next.dockEnabled)
    if (patch && 'mobileEnabled' in patch) await mobile.apply(next.mobileEnabled)
    return loadSettings()
  })
  ipcMain.handle('overlay:info', () => overlay.status())
  ipcMain.handle('overlay:test', () => {
    // Satu per satu, supaya animasi masuknya terlihat seperti komentar sungguhan
    sampleRows().forEach((row, i) => setTimeout(() => overlay.sendRows([{ ...row, t: Date.now() }]), i * 700))
  })
  ipcMain.handle('dock:info', () => dock.status())
  ipcMain.handle('mobile:info', () => mobile.status())
  ipcMain.handle('mobile:reset', () => {
    saveSettings({ mobileToken: newShortToken() })
    mobile.kick()
    return mobile.status()
  })
  ipcMain.handle('app:copy', (_e, text: unknown) => clipboard.writeText(String(text ?? '').slice(0, 100_000)))

  ipcMain.handle('update:get', () => updater.get())
  ipcMain.handle('update:check', () => updater.check())
  ipcMain.handle('update:download', () => updater.download())
  ipcMain.handle('update:install', () => updater.install())

  ipcMain.handle('source:add', (_e, platform: Platform) => sources.add(platform))
  ipcMain.handle('source:remove', (_e, id: unknown) => sources.remove(String(id)))
  ipcMain.handle('source:connect', (_e, id: unknown, input: unknown) => sources.connect(String(id), String(input ?? '')))
  ipcMain.handle('source:disconnect', (_e, id: unknown) => sources.disconnect(String(id)))

  ipcMain.handle('live:pin', (_e, c: ChatItem | null) => feed.setPin(c))

  ipcMain.handle('app:memory', () => memoryMB())
  ipcMain.handle('app:diag', () => sources.diag())
  ipcMain.handle('youtube:report', () => sources.youtubeReport())
  ipcMain.handle('chat:report', () => sources.chatReport())
  ipcMain.handle('app:minimize', () => win?.minimize())
  ipcMain.handle('app:quit', () => app.quit())
  // Hanya URL yang persis sama dengan salah satu LINKS yang boleh dibuka
  ipcMain.handle('app:openExternal', (_e, url: unknown) => {
    const u = String(url ?? '')
    if ((Object.values(LINKS) as string[]).includes(u) && isLinkReady(u)) void shell.openExternal(u)
  })
  ipcMain.handle('app:restart', () => {
    flushSettings()
    app.relaunch()
    app.exit(0)
  })
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.showInactive()
  }
})

app.whenReady().then(() => {
  if (!gotLock) return
  bootLog('app ready')
  try {
    registerIpc()
    createWindow()
    bootLog('jendela dibuat')
  } catch (e) {
    fatal('Gagal membuat jendela', e)
    return
  }
  try {
    createTray()
  } catch (e) {
    logError('createTray', e) // tray gagal tidak boleh membatalkan aplikasi
  }

  // Server overlay OBS dan halaman HP: hanya jalan bila diaktifkan di Pengaturan
  ensureTokens()
  if (loadSettings().overlayEnabled) void overlay.apply(true).catch((e) => logError('overlay', e))
  if (loadSettings().dockEnabled) void dock.apply(true).catch((e) => logError('dock', e))
  if (loadSettings().mobileEnabled) void mobile.apply(true).catch((e) => logError('mobile', e))

  powerMonitor.on('resume', () => sources.onResume())
  if (app.isPackaged && loadSettings().autoCheckUpdate) setTimeout(() => void updater.check(), 8000)

  globalShortcut.register('CommandOrControl+Shift+O', toggleVisible)
  globalShortcut.register('CommandOrControl+Shift+C', () => applyClickThrough(!loadSettings().clickThrough))
})

app.on('before-quit', () => {
  quitting = true
  flushSettings()
  sources.dispose()
  overlay.dispose()
  dock.dispose()
  mobile.dispose()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (quitting || process.platform !== 'darwin') app.quit()
})
