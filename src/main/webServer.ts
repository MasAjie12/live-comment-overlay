import http from 'http'
import type { IncomingMessage, Server, ServerResponse } from 'http'
import { randomBytes, timingSafeEqual } from 'crypto'
import { networkInterfaces } from 'os'
import type { FeedEvent, LiveFeed } from './liveFeed'
import type { FeedRow, ServerInfo } from '../shared/types'
import badgesCss from '../web/badges.css?raw'
import feedCss from '../web/feed.css?raw'
import feedJs from '../web/feed.js?raw'
import streamJs from '../web/stream.js?raw'
import overlayHtml from '../web/overlay.html?raw'
import overlayCss from '../web/overlay.css?raw'
import overlayJs from '../web/overlay.js?raw'
import mobileHtml from '../web/mobile.html?raw'
import mobileCss from '../web/mobile.css?raw'
import mobileJs from '../web/mobile.js?raw'

const PORT_TRIES = 10
const MAX_CLIENTS = 12
const PING_MS = 15_000

const ASSETS: Record<string, string> = {
  'badges.css': badgesCss,
  'feed.css': feedCss,
  'feed.js': feedJs,
  'stream.js': streamJs,
  'overlay.css': overlayCss,
  'overlay.js': overlayJs,
  'mobile.css': mobileCss,
  'mobile.js': mobileJs
}

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src https: data:; connect-src 'self'; base-uri 'none'; form-action 'none'"

/** Dock OBS memakai halaman HP, ditambah tombol sematkan */
const PAGES = { overlay: overlayHtml, mobile: mobileHtml, dock: mobileHtml.replace('<body>', '<body class="dock">') }

export interface WebServerOptions {
  /** 'local' = hanya komputer ini (OBS). 'lan' = perangkat di jaringan lokal (HP) */
  scope: 'local' | 'lan'
  /** Port pilihan; jika terpakai program lain dicoba port berikutnya */
  port: number
  path: string
  page: 'overlay' | 'mobile' | 'dock'
  version: string
  token(): string
  /** data tambahan untuk halaman saat pertama tersambung */
  extra?(): Record<string, unknown>
  /** Hanya dock: sematkan baris dengan id ini, null = lepas */
  pin?(id: string | null): boolean
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Alamat jaringan lokal: loopback, 10/8, 172.16/12, 192.168/16, link-local, dan CGNAT (100.64/10) */
export function isPrivateIp(addr: string): boolean {
  const ip = addr.replace(/^::ffff:/, '')
  if (ip === '::1') return true
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b] = p
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)
}

/** Alamat IPv4 komputer ini di jaringan lokal. Adaptor virtual (Hyper-V, WSL, VPN) ditaruh paling akhir. */
export function lanAddresses(nets = networkInterfaces()): string[] {
  const found: { ip: string; rank: number }[] = []
  for (const [name, list] of Object.entries(nets)) {
    for (const n of list ?? []) {
      if (n.family !== 'IPv4' || n.internal || !isPrivateIp(n.address) || n.address.startsWith('169.254.')) continue
      const virtual = /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|tailscale|zerotier|hamachi|vpn|tun|tap/i.test(name)
      found.push({ ip: n.address, rank: (virtual ? 10 : 0) + (n.address.startsWith('192.168.') ? 0 : 1) })
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.ip)
}

/**
 * Server kecil untuk halaman overlay OBS, dock OBS, atau halaman HP. Setiap halaman butuh kode acak di alamatnya. Data dikirim
 * lewat Server-Sent Events, jadi tidak perlu library tambahan. Halaman tidak bisa mengirim perintah ke
 * aplikasi, kecuali dock yang boleh menyematkan komentar.
 */
export class WebServer {
  private server: Server | null = null
  private clients = new Set<ServerResponse>()
  private port = 0
  private error: string | undefined
  private unsub: (() => void) | null = null
  private ping: NodeJS.Timeout | null = null
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private feed: LiveFeed,
    private opts: WebServerOptions
  ) {}

  /** Nyalakan atau matikan. Panggilan beruntun dijalankan bergiliran agar tidak saling mendahului. */
  apply(enabled: boolean): Promise<void> {
    this.queue = this.queue.then(() => (enabled ? this.start() : this.stop()))
    return this.queue
  }

  dispose(): void {
    this.stop()
  }

  status(): ServerInfo {
    const running = !!this.server
    const hosts = this.opts.scope === 'local' ? ['127.0.0.1'] : lanAddresses()
    return {
      enabled: running,
      urls: running ? hosts.map((h) => `http://${h}:${this.port}${this.opts.path}?token=${this.opts.token()}`) : [],
      clients: this.clients.size,
      error: this.error ?? (running && !hosts.length ? 'Komputer ini belum terhubung ke jaringan WiFi atau LAN.' : undefined)
    }
  }

  /** Kirim baris khusus ke halaman yang terbuka tanpa menyimpannya (komentar contoh) */
  sendRows(rows: FeedRow[]): void {
    this.broadcast('rows', rows)
  }

  /** Putuskan semua halaman, mis. setelah kodenya diganti */
  kick(): void {
    for (const c of this.clients) c.end()
    this.clients.clear()
  }

  private async start(): Promise<void> {
    if (this.server) return
    this.error = undefined
    const server = http.createServer((req, res) => this.handle(req, res))
    server.on('clientError', (_e, socket) => socket.destroy())
    const host = this.opts.scope === 'local' ? '127.0.0.1' : '0.0.0.0'

    const listen = (port: number): Promise<void> =>
      new Promise((resolve, reject) => {
        const fail = (e: Error): void => {
          server.off('listening', done)
          reject(e)
        }
        const done = (): void => {
          server.off('error', fail)
          resolve()
        }
        server.once('error', fail)
        server.once('listening', done)
        server.listen(port, host)
      })

    const { port } = this.opts
    for (let p = port; p < port + PORT_TRIES; p++) {
      try {
        await listen(p)
        this.port = p
        break
      } catch (e: any) {
        // EACCES: rentang port dicadangkan Windows (mis. oleh Hyper-V), coba berikutnya
        if (e?.code !== 'EADDRINUSE' && e?.code !== 'EACCES') {
          this.error = `Server gagal dijalankan: ${String(e?.message ?? e).slice(0, 100)}`
          return
        }
      }
    }
    if (!server.listening) {
      this.error = `Port ${port}-${port + PORT_TRIES - 1} sedang dipakai program lain.`
      return
    }
    this.server = server
    this.unsub = this.feed.subscribe((name, data) => {
      if (name !== 'config' || this.opts.page === 'overlay') this.broadcast(name, data)
    })
    this.ping = setInterval(() => this.broadcast('ping', 1), PING_MS)
  }

  private stop(): void {
    this.unsub?.()
    this.unsub = null
    if (this.ping) clearInterval(this.ping)
    this.ping = null
    this.error = undefined
    this.kick()
    this.server?.close()
    this.server = null
  }

  private broadcast(name: FeedEvent | 'ping', data: unknown): void {
    if (!this.clients.size) return
    const chunk = `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`
    for (const c of this.clients) c.write(chunk)
  }

  private send(res: ServerResponse, code: number, type: string, body: string): void {
    res.writeHead(code, {
      'Content-Type': `${type}; charset=utf-8`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': CSP
    })
    res.end(body)
  }

  private allowed(req: IncomingMessage): boolean {
    if (!isPrivateIp(req.socket.remoteAddress ?? '')) return false
    // Host harus berupa alamat IP lokal, supaya halaman web lain tidak bisa masuk lewat DNS rebinding
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '')
    return host === 'localhost' || (this.opts.scope === 'local' ? host === '127.0.0.1' : isPrivateIp(host))
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    if (!this.allowed(req)) return this.send(res, 403, 'text/plain', 'Forbidden')
    const pinning = req.method === 'POST' && !!this.opts.pin
    if (req.method !== 'GET' && !pinning) return this.send(res, 405, 'text/plain', 'Method not allowed')

    let url: URL
    try {
      url = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      return this.send(res, 400, 'text/plain', 'Bad request')
    }

    if (pinning) {
      if (url.pathname !== '/pin') return this.send(res, 404, 'text/plain', 'Not found')
      if (!safeEqual(url.searchParams.get('token') ?? '', this.opts.token())) return this.send(res, 403, 'text/plain', 'Forbidden')
      return this.opts.pin!(url.searchParams.get('id')) ? this.send(res, 200, 'text/plain', 'OK') : this.send(res, 404, 'text/plain', 'Not found')
    }

    // CSS dan JS tidak memuat data apa pun, jadi tidak butuh kode
    const asset = url.pathname.match(/^\/assets\/([a-z.]+)$/)?.[1]
    if (asset && Object.hasOwn(ASSETS, asset)) {
      return this.send(res, 200, asset.endsWith('.css') ? 'text/css' : 'text/javascript', ASSETS[asset])
    }

    if (url.pathname !== this.opts.path && url.pathname !== '/events') return this.send(res, 404, 'text/plain', 'Not found')
    if (!safeEqual(url.searchParams.get('token') ?? '', this.opts.token())) {
      return this.send(res, 403, 'text/plain', 'Kode di alamat ini salah atau sudah diganti. Ambil alamat terbaru dari Pengaturan aplikasi.')
    }
    if (url.pathname === this.opts.path) {
      return this.send(res, 200, 'text/html', PAGES[this.opts.page])
    }

    if (this.clients.size >= MAX_CLIENTS) return this.send(res, 503, 'text/plain', 'Terlalu banyak halaman terbuka.')
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff'
    })
    const init = {
      version: this.opts.version,
      rows: this.feed.rows,
      pin: this.feed.pin,
      stats: this.feed.stats,
      status: this.feed.statusList(),
      ...this.opts.extra?.()
    }
    res.write(`retry: 2000\nevent: init\ndata: ${JSON.stringify(init)}\n\n`)
    this.clients.add(res)
    const gone = (): void => void this.clients.delete(res)
    res.on('close', gone)
    res.on('error', gone)
  }
}

export const newToken = (): string => randomBytes(16).toString('hex')
/** Kode pendek tanpa huruf yang mirip (0/o, 1/l/i), agar masih masuk akal diketik di HP */
export function newShortToken(): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'
  let out = ''
  while (out.length < 10) for (const b of randomBytes(16)) if (b < 248 && out.length < 10) out += abc[b % 31]
  return out
}
