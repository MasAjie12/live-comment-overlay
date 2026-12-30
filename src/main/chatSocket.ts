import WebSocket from 'ws'
import { isBusy } from '../shared/sources'
import type { ChatItem, ConnState, GiftItem, PaidInfo, Platform, Stats } from '../shared/types'
import { publishBatch, publishStatus } from './bus'

const FLUSH_MS = 250
const MAX_PENDING = 500
const IDS_CAP = 5000
const MAX_ATTEMPTS = 40
const READY_TIMEOUT_MS = 15_000
/** Tanpa data selama ini koneksi diperiksa dengan ping; bila tetap sunyi dianggap mati */
const QUIET_MS = 45_000
const DEAD_MS = 90_000

/** Kegagalan yang tidak akan sembuh dengan mencoba lagi, dengan pesan untuk pengguna */
export class ChatError extends Error {
  constructor(
    public state: ConnState,
    message: string
  ) {
    super(message)
  }
}

/** `${platform}:${channel}` yang sedang dipantau -> Source.id, supaya satu live tidak tersambung dua kali */
const active = new Map<string, string>()

/** Bagian yang sama untuk platform yang chat-nya dibaca lewat WebSocket (Twitch dan Kick) */
export abstract class ChatSocket {
  protected abstract readonly platform: Platform
  /** Pesan ping sesuai protokol platform */
  protected abstract readonly ping: string

  protected channel = ''
  protected label = ''
  protected title = ''
  private state: ConnState = 'idle'
  private ws: WebSocket | null = null
  private run = 0
  private seq = 0
  private attempts = 0
  private everConnected = false
  private lastData = 0
  private retryTimer: NodeJS.Timeout | null = null
  private readyTimer: NodeJS.Timeout | null = null
  private flushTimer: NodeJS.Timeout | null = null
  private watchdog: NodeJS.Timeout | null = null
  private chats: ChatItem[] = []
  private gifts: GiftItem[] = []
  private stats: Stats | undefined
  private ids = new Set<string>()
  /** Untuk laporan diagnostik */
  private counts: Record<string, number> = {}
  private samples: string[] = []
  private lastError = ''

  constructor(protected source: string) {}

  /** Nama channel dari input pengguna, atau null bila tidak dikenali */
  protected abstract parse(input: string): string | null
  /** Siapkan sambungan dan kembalikan alamat WebSocket */
  protected abstract prepare(): Promise<string>
  protected abstract onOpen(): void
  protected abstract onMessage(raw: string): void
  /** Bersihkan keadaan khusus platform saat pindah channel */
  protected reset(): void {}
  /** Dipanggil setiap kali berhasil tersambung, dan sesudahnya setiap kali sambungan ditutup */
  protected onConnected(): void {}
  protected onClosed(): void {}

  async connect(input: string): Promise<void> {
    const channel = this.parse((input || '').trim())
    if (!channel) return this.setStatus('error', 'Nama channel tidak dikenali. Isi nama channel atau tempel link-nya.')
    const owner = active.get(`${this.platform}:${channel}`)
    if (owner && owner !== this.source) return this.setStatus('error', 'Channel ini sudah tersambung di baris lain.')
    this.stop()
    if (active.get(`${this.platform}:${this.channel}`) === this.source) active.delete(`${this.platform}:${this.channel}`)
    this.reset()
    this.channel = this.label = channel
    this.title = ''
    this.chats = []
    this.gifts = []
    this.stats = undefined
    this.ids.clear()
    this.counts = {}
    this.samples = []
    this.lastError = ''
    this.attempts = 0
    this.everConnected = false
    await this.start()
  }

  disconnect(): void {
    this.stop()
    this.setStatus('idle')
  }

  dispose(): void {
    this.stop()
  }

  /** Komputer bangun dari sleep: koneksi lama pasti sudah mati */
  onResume(): void {
    if (this.state === 'connected') this.drop('komputer bangun dari sleep')
  }

  getReport(): string {
    return [
      `${this.platform} | status: ${this.state} | channel: ${this.channel || '-'} | percobaan: ${this.attempts}`,
      `Kesalahan terakhir: ${this.lastError || '-'}`,
      '[pesan yang diterima]',
      ...Object.entries(this.counts).map(([k, v]) => `${k}: ${v}`),
      '[contoh pesan yang belum dikenal]',
      ...(this.samples.length ? this.samples : ['(tidak ada)'])
    ].join('\n')
  }

  private async start(): Promise<void> {
    const run = ++this.run
    if (this.everConnected) this.setStatus('reconnecting', `Menyambung ulang (percobaan ${this.attempts})…`)
    else this.setStatus('connecting')
    try {
      const url = await this.prepare()
      if (run !== this.run) return
      const ws = new WebSocket(url)
      this.ws = ws
      ws.on('open', () => run === this.run && this.onOpen())
      ws.on('message', (data) => {
        if (run !== this.run) return
        this.lastData = Date.now()
        try {
          this.onMessage(String(data))
        } catch (e) {
          this.note(e)
        }
      })
      ws.on('error', (e) => run === this.run && this.note(e))
      ws.on('close', () => run === this.run && this.drop('koneksi ditutup'))
      this.readyTimer = setTimeout(() => this.drop('tidak ada jawaban'), READY_TIMEOUT_MS)
    } catch (e) {
      if (run === this.run) this.fail(e)
    }
  }

  /** Dipanggil platform setelah berhasil masuk ke chat */
  protected ready(): void {
    if (this.state === 'connected') return
    if (this.readyTimer) clearTimeout(this.readyTimer)
    this.attempts = 0
    this.everConnected = true
    this.lastData = Date.now()
    this.setStatus('connected')
    this.flushTimer = setInterval(() => this.flush(), FLUSH_MS)
    this.watchdog = setInterval(() => {
      const quiet = Date.now() - this.lastData
      if (quiet > DEAD_MS) this.drop('koneksi mati')
      else if (quiet > QUIET_MS) this.send(this.ping)
    }, 15_000)
    this.onConnected()
  }

  protected send(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text)
  }

  /** Berhenti dengan pesan bila tidak bisa sembuh sendiri, selain itu coba lagi */
  protected fail(e: unknown): void {
    this.note(e)
    if (!(e instanceof ChatError)) return this.drop()
    this.stop()
    this.setStatus(e.state, e.message)
  }

  protected drop(reason?: string): void {
    if (reason) this.lastError = `Terputus: ${reason}`
    this.stop()
    // Belum pernah tersambung: cukup beberapa kali, supaya pengguna tidak menunggu tanpa kabar
    if (++this.attempts > (this.everConnected ? MAX_ATTEMPTS : 3)) {
      return this.setStatus('error', 'Tidak bisa tersambung. Periksa internet, lalu klik Hubungkan lagi.')
    }
    const delay = Math.min(2000 * 2 ** (this.attempts - 1), 60_000)
    this.setStatus(this.everConnected ? 'reconnecting' : 'connecting', `Mencoba lagi dalam ${Math.round(delay / 1000)} detik…`)
    this.retryTimer = setTimeout(() => void this.start(), delay)
  }

  private stop(): void {
    this.run++
    this.flush()
    for (const t of [this.retryTimer, this.readyTimer]) if (t) clearTimeout(t)
    for (const t of [this.flushTimer, this.watchdog]) if (t) clearInterval(t)
    const ws = this.ws
    this.ws = null
    // Handler error tetap terpasang: menutup koneksi yang belum terbuka memunculkan error
    ws?.close()
    this.onClosed()
  }

  /* ---------- Data ---------- */

  protected count(type: string, known: boolean, raw: string): void {
    if (type in this.counts || Object.keys(this.counts).length < 40) this.counts[type] = (this.counts[type] ?? 0) + 1
    if (!known && this.counts[type] === 1 && this.samples.length < 8) this.samples.push(raw.slice(0, 600))
  }

  /** True bila pesan dengan ID ini sudah pernah diterima */
  protected isDuplicate(id: unknown): boolean {
    if (typeof id !== 'string' || !id) return false
    if (this.ids.has(id)) return true
    this.ids.add(id)
    if (this.ids.size > IDS_CAP) this.ids.delete(this.ids.values().next().value as string)
    return false
  }

  protected pushChat(c: Omit<ChatItem, 'id' | 'platform'>): void {
    this.chats.push({ ...c, id: ++this.seq, platform: this.platform })
    if (this.chats.length > MAX_PENDING) this.chats.shift()
  }

  /** Baris khusus: langganan, raid, dan sejenisnya */
  protected pushSpecial(user: string, nick: string, amount: string, text: string, kind: PaidInfo['kind'] = 'member'): void {
    this.pushChat({ user, nick, text, paid: { kind, amount } })
  }

  protected pushGift(g: Omit<GiftItem, 'id' | 'diamonds'>): void {
    this.gifts.push({ ...g, id: ++this.seq, diamonds: 0 })
  }

  protected setViewers(viewers: number): void {
    this.stats = { viewers, totalViewers: 0, likes: 0 }
  }

  private flush(): void {
    if (!this.chats.length && !this.gifts.length && !this.stats) return
    publishBatch({ source: this.source, platform: this.platform, chats: this.chats, gifts: this.gifts, events: [], stats: this.stats })
    this.chats = []
    this.gifts = []
    this.stats = undefined
  }

  private note(e: unknown): void {
    this.lastError = String((e as Error)?.message ?? e).slice(0, 200)
    console.error(`[${this.platform}]`, this.lastError)
  }

  private setStatus(state: ConnState, message?: string): void {
    this.state = state
    const key = `${this.platform}:${this.channel}`
    if (isBusy(state)) active.set(key, this.source)
    else if (active.get(key) === this.source) active.delete(key)
    publishStatus({ source: this.source, platform: this.platform, state, message, username: this.label, title: this.title })
  }
}
