import { app, net } from 'electron'
import { spawn } from 'child_process'
import { createHash } from 'crypto'
import { createReadStream } from 'fs'
import { mkdir, open, rename, rm } from 'fs/promises'
import { join } from 'path'
import type { UpdateState } from '../shared/types'

const REPO = 'MasAjie12/live-comment-overlay'
const API = `https://api.github.com/repos/${REPO}/releases/latest`
const MAX_BYTES = 500 * 1024 * 1024
/** Unduhan dibatalkan bila tidak ada data masuk selama ini */
const IDLE_MS = 45_000
const HEADERS = { 'User-Agent': 'live-comment-overlay-updater' }

interface Installer {
  version: string
  url: string
  size: number
  sha256: string
}

/** Bandingkan versi X.Y.Z: positif bila a lebih baru dari b */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] => {
    const m = v.match(/^v?(\d+)\.(\d+)\.(\d+)$/)
    if (!m) throw new Error(`Format versi tidak dikenali: ${v.slice(0, 30)}`)
    return m.slice(1).map(Number)
  }
  const x = parse(a)
  const y = parse(b)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** Ambil installer dari data rilis GitHub. Rilis tanpa checksum SHA-256 ditolak. */
export function pickInstaller(release: any): Installer {
  const version = String(release?.tag_name ?? '').replace(/^v/, '')
  const name = `live-comment-overlay-setup-${version}.exe`
  const asset = (release?.assets ?? []).find((a: any) => a?.name === name)
  if (!asset) throw new Error(`Rilis ${version} belum memuat installer. Coba lagi beberapa menit lagi.`)
  const url = String(asset.browser_download_url ?? '')
  const size = Number(asset.size)
  const sha256 = String(asset.digest ?? '').match(/^sha256:([0-9a-f]{64})$/i)?.[1]?.toLowerCase()
  if (!url.startsWith(`https://github.com/${REPO}/releases/download/`)) throw new Error('Alamat installer tidak dikenali.')
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_BYTES) throw new Error('Ukuran installer tidak wajar.')
  if (!sha256) throw new Error('Rilis ini tidak memiliki checksum, jadi tidak dipasang otomatis.')
  return { version, url, size, sha256 }
}

async function hashFile(path: string): Promise<string> {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer)
  return h.digest('hex')
}

/**
 * Pembaruan dari GitHub Releases: periksa, unduh dengan verifikasi SHA-256, lalu pasang dan buka ulang aplikasi.
 * Tidak ada yang diunduh atau dipasang tanpa diklik, supaya siaran yang sedang berjalan tidak terganggu.
 */
export class Updater {
  private state: UpdateState = { status: 'idle', current: app.getVersion(), progress: 0 }
  private installer: Installer | null = null
  private file = ''
  private busy = false

  constructor(private notify: (s: UpdateState) => void) {}

  get(): UpdateState {
    return this.state
  }

  private set(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, message: undefined, ...patch }
    this.notify(this.state)
    return this.state
  }

  /** Jalankan satu pekerjaan pada satu waktu; kegagalan ditampilkan sebagai status, bukan dilempar */
  private async run(job: () => Promise<UpdateState>): Promise<UpdateState> {
    if (this.busy) return this.state
    this.busy = true
    try {
      return await job()
    } catch (e: any) {
      const offline = /ERR_(INTERNET|NAME_NOT|CONNECTION|NETWORK|TIMED)/.test(String(e?.message))
      return this.set({ status: 'error', progress: 0, message: offline ? 'Tidak ada koneksi internet.' : String(e?.message ?? e).slice(0, 200) })
    } finally {
      this.busy = false
    }
  }

  check(): Promise<UpdateState> {
    if (!app.isPackaged) return Promise.resolve(this.set({ status: 'unsupported', message: 'Pembaruan hanya tersedia di aplikasi yang sudah diinstal.' }))
    if (this.state.status === 'ready') return Promise.resolve(this.state)
    return this.run(async () => {
      this.set({ status: 'checking' })
      const res = await net.fetch(API, {
        headers: { ...HEADERS, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(20_000)
      })
      if (res.status === 403 || res.status === 429) throw new Error('GitHub sedang membatasi permintaan. Coba lagi nanti.')
      if (res.status === 404) return this.set({ status: 'latest' })
      if (!res.ok) throw new Error(`GitHub tidak bisa diperiksa (HTTP ${res.status}).`)
      const release: any = await res.json()
      const latest = String(release.tag_name ?? '').replace(/^v/, '')
      const info = { latest, notes: String(release.body ?? '').slice(0, 20_000).trim(), publishedAt: String(release.published_at ?? '') }
      if (compareVersions(latest, app.getVersion()) <= 0) return this.set({ status: 'latest', ...info })
      if (process.env.PORTABLE_EXECUTABLE_FILE) {
        return this.set({ status: 'unsupported', ...info, message: `Versi ${latest} tersedia. Versi portable perlu diunduh manual dari halaman rilis.` })
      }
      this.installer = pickInstaller(release)
      return this.set({ status: 'available', ...info, size: this.installer.size, progress: 0 })
    })
  }

  download(): Promise<UpdateState> {
    const ins = this.installer
    if (!ins || this.state.status === 'ready') return Promise.resolve(this.state)
    return this.run(async () => {
      this.set({ status: 'downloading', progress: 0 })
      const dir = join(app.getPath('userData'), 'updates')
      await rm(dir, { recursive: true, force: true })
      await mkdir(dir, { recursive: true })
      const part = join(dir, 'installer.part')
      const abort = new AbortController()
      let idle = setTimeout(() => abort.abort(), IDLE_MS)
      const out = await open(part, 'wx')
      try {
        const res = await net.fetch(ins.url, { headers: HEADERS, signal: abort.signal })
        if (!res.ok || !res.body) throw new Error(`Unduhan gagal (HTTP ${res.status}).`)
        const hash = createHash('sha256')
        const reader = res.body.getReader()
        let got = 0
        let shown = 0
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          clearTimeout(idle)
          idle = setTimeout(() => abort.abort(), IDLE_MS)
          got += value.length
          if (got > ins.size) throw new Error('Ukuran unduhan tidak cocok dengan data GitHub.')
          hash.update(value)
          await out.writeFile(value)
          const pct = Math.floor((got / ins.size) * 100)
          if (pct !== shown) this.set({ status: 'downloading', progress: (shown = pct) })
        }
        if (got !== ins.size || hash.digest('hex') !== ins.sha256) throw new Error('Berkas unduhan rusak atau tidak lengkap. Coba unduh lagi.')
      } catch (e) {
        await out.close()
        await rm(part, { force: true })
        if (abort.signal.aborted) throw new Error('Unduhan terhenti karena koneksi terputus. Coba lagi.')
        throw e
      } finally {
        clearTimeout(idle)
      }
      await out.close()
      this.file = join(dir, `live-comment-overlay-setup-${ins.version}.exe`)
      await rename(part, this.file)
      return this.set({ status: 'ready', progress: 100 })
    })
  }

  install(): Promise<UpdateState> {
    const ins = this.installer
    if (!ins || this.state.status !== 'ready') return Promise.resolve(this.state)
    return this.run(async () => {
      // Diperiksa sekali lagi tepat sebelum dijalankan, kalau-kalau berkas berubah sejak diunduh
      if ((await hashFile(this.file).catch(() => '')) !== ins.sha256) {
        this.set({ status: 'available', progress: 0 })
        throw new Error('Installer berubah sejak diunduh. Unduh ulang.')
      }
      // Argumen installer NSIS electron-builder: pasang tanpa dialog, lalu buka lagi aplikasinya
      const child = spawn(this.file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' })
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', reject)
      })
      child.unref()
      this.set({ status: 'installing', message: 'Memasang pembaruan. Aplikasi akan terbuka lagi sendiri.' })
      setTimeout(() => app.quit(), 600)
      return this.state
    })
  }
}
