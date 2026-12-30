import { onBatch, onStatus } from './bus'
import type { Batch, ChatPart, FeedRow, Platform, Stats, StatusPayload } from '../shared/types'

/** Baris terakhir yang disimpan di memori, supaya halaman yang baru dibuka tidak kosong */
const BUFFER_ROWS = 200

const https = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined)
const clip = (s: unknown, n: number): string => String(s ?? '').slice(0, n)

/** Ubah satu batch (TikTok / YouTube) menjadi baris: komentar, gift, follow, share. Join tidak dikirim. */
export function toRows(b: Batch, nextId: () => string, now: number): FeedRow[] {
  const rows: FeedRow[] = []
  for (const c of b.chats) {
    const parts = c.parts
      ?.filter((p) => p.t === 'text' || /^https:\/\//i.test(p.url))
      .slice(0, 40)
      .map((p): ChatPart => (p.t === 'text' ? { t: 'text', v: clip(p.v, 500) } : { t: 'emoji', url: p.url, alt: clip(p.alt, 40) }))
    rows.push({
      id: nextId(),
      t: now,
      platform: c.platform,
      kind: 'chat',
      nick: clip(c.nick, 60),
      user: clip(c.user, 80),
      text: clip(c.text, 500),
      avatar: https(c.avatar),
      parts: parts?.length ? parts : undefined,
      paid: c.paid,
      level: c.level,
      team: c.team
    })
  }
  for (const e of b.events) {
    if (e.kind === 'join') continue
    rows.push({ id: nextId(), t: now, platform: b.platform, kind: e.kind, nick: clip(e.nick, 60), user: clip(e.user, 80), text: '', avatar: https(e.avatar) })
  }
  for (const g of b.gifts) {
    rows.push({
      id: nextId(),
      t: now,
      platform: b.platform,
      kind: 'gift',
      nick: clip(g.nick, 60),
      user: clip(g.user, 80),
      text: `mengirim ${clip(g.gift, 60)}`,
      count: g.count,
      avatar: https(g.avatar),
      image: https(g.image)
    })
  }
  return rows
}

export type FeedEvent = 'rows' | 'stats' | 'status' | 'clear' | 'config'

/** Keadaan live terkini (baris terakhir, statistik, status) untuk semua halaman web */
export class LiveFeed {
  rows: FeedRow[] = []
  stats: Partial<Record<Platform, Stats>> = {}
  status: Partial<Record<Platform, StatusPayload>> = {}
  private listeners = new Set<(name: FeedEvent, data: unknown) => void>()
  // Awalan unik per sesi: tanpa ini, halaman OBS yang tetap terbuka saat aplikasi dibuka ulang akan mengira
  // komentar baru (nomor mulai dari 1 lagi) sudah pernah ditampilkan lalu membuangnya.
  private readonly session = Date.now().toString(36)
  private seq = 0

  constructor() {
    onBatch((b) => {
      if (b.stats) {
        this.stats[b.platform] = b.stats
        this.emit('stats', { platform: b.platform, stats: b.stats })
      }
      this.push(toRows(b, () => this.nextId(), Date.now()))
    })
    onStatus((s) => {
      const before = this.status[s.platform]?.state
      // Mulai menyambung ke live baru: komentar live sebelumnya tidak relevan lagi
      if (s.state === 'connecting' && before !== 'connecting') this.clear(s.platform)
      this.status[s.platform] = s
      this.emit('status', s)
    })
  }

  nextId(): string {
    return `${this.session}-${++this.seq}`
  }

  subscribe(l: (name: FeedEvent, data: unknown) => void): () => void {
    this.listeners.add(l)
    return () => void this.listeners.delete(l)
  }

  emit(name: FeedEvent, data: unknown): void {
    for (const l of this.listeners) l(name, data)
  }

  private push(rows: FeedRow[]): void {
    if (!rows.length) return
    this.rows.push(...rows)
    if (this.rows.length > BUFFER_ROWS) this.rows.splice(0, this.rows.length - BUFFER_ROWS)
    this.emit('rows', rows)
  }

  private clear(platform: Platform): void {
    this.rows = this.rows.filter((r) => r.platform !== platform)
    delete this.stats[platform]
    this.emit('clear', { platform })
  }
}
