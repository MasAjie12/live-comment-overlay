import { onBatch, onStatus } from './bus'
import { sourceNo } from '../shared/sources'
import type { Batch, ChatItem, ChatPart, FeedRow, Source, Stats, StatusPayload } from '../shared/types'

/** Baris terakhir yang disimpan di memori, supaya halaman yang baru dibuka tidak kosong */
const BUFFER_ROWS = 200

const https = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined)
const clip = (s: unknown, n: number): string => String(s ?? '').slice(0, n)

/** Ubah satu batch (TikTok / YouTube) menjadi baris: komentar, gift, follow, share. Join tidak dikirim. */
export function toRows(b: Batch, nextId: () => string, now: number, no?: number): FeedRow[] {
  const rows: FeedRow[] = []
  for (const c of b.chats) {
    const parts = c.parts
      ?.filter((p) => p.t === 'text' || /^https:\/\//i.test(p.url))
      .slice(0, 40)
      .map((p): ChatPart => (p.t === 'text' ? { t: 'text', v: clip(p.v, 500) } : { t: 'emoji', url: p.url, alt: clip(p.alt, 40) }))
    rows.push({
      id: nextId(),
      cid: c.id,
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
      role: c.role,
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
  for (const r of rows) {
    r.source = b.source
    r.no = no
  }
  return rows
}

export type FeedEvent = 'rows' | 'stats' | 'status' | 'clear' | 'config' | 'pin'

/** Keadaan live terkini (baris terakhir, statistik, status) untuk semua halaman web */
export class LiveFeed {
  rows: FeedRow[] = []
  /** Komentar yang disematkan pengguna, paling banyak satu */
  pin: FeedRow | null = null
  /** per Source.id */
  stats: Record<string, Stats> = {}
  private status: Record<string, StatusPayload> = {}
  private listeners = new Set<(name: FeedEvent, data: unknown) => void>()
  // Awalan unik per sesi: tanpa ini, halaman OBS yang tetap terbuka saat aplikasi dibuka ulang akan mengira
  // komentar baru (nomor mulai dari 1 lagi) sudah pernah ditampilkan lalu membuangnya.
  private readonly session = Date.now().toString(36)
  private seq = 0

  constructor(private sources: () => Source[] = () => []) {
    onBatch((b) => {
      if (b.stats) {
        this.stats[b.source] = b.stats
        this.emit('stats', { source: b.source, stats: b.stats })
      }
      this.push(toRows(b, () => this.nextId(), Date.now(), this.no(b.source)))
    })
    onStatus((s) => {
      const before = this.status[s.source]?.state
      // Mulai menyambung ke live baru: komentar live sebelumnya tidak relevan lagi
      if (s.state === 'connecting' && before !== 'connecting') this.clear(s.source)
      this.status[s.source] = s
      this.emit('status', this.statusList())
    })
  }

  /** Nomor live, hanya bila ada beberapa live aktif di platform yang sama */
  no(id: string): number | undefined {
    return sourceNo(this.sources(), (s) => this.status[s]?.state, id)
  }

  /** Status semua live sesuai urutan di aplikasi */
  statusList(): (StatusPayload & { no?: number })[] {
    return this.sources().flatMap((s) => (this.status[s.id] ? [{ ...this.status[s.id], no: this.no(s.id) }] : []))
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

  setPin(c: ChatItem | null): void {
    this.pin = c
      ? toRows({ source: c.source ?? '', platform: c.platform, chats: [c], gifts: [], events: [] }, () => this.nextId(), Date.now(), c.no)[0]
      : null
    this.emit('pin', this.pin)
  }

  /** Sematkan baris yang masih tersimpan (dari dock OBS). null = lepas. false bila barisnya sudah tidak ada. */
  pinRow(id: string | null): boolean {
    const row = id ? this.rows.find((r) => r.id === id && r.kind === 'chat') : null
    if (row === undefined) return false
    this.pin = row
    this.emit('pin', row)
    return true
  }

  private push(rows: FeedRow[]): void {
    if (!rows.length) return
    this.rows.push(...rows)
    if (this.rows.length > BUFFER_ROWS) this.rows.splice(0, this.rows.length - BUFFER_ROWS)
    this.emit('rows', rows)
  }

  private clear(source: string): void {
    this.rows = this.rows.filter((r) => r.source !== source)
    delete this.stats[source]
    this.emit('clear', { source })
    if (this.pin?.source === source) this.setPin(null)
  }
}
