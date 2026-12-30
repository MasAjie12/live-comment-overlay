import { net } from 'electron'
import type { ChatPart, Role } from '../shared/types'
import { ChatError, ChatSocket } from './chatSocket'

/**
 * Kick tidak menyediakan jalur resmi untuk membaca chat langsung dari komputer pengguna, jadi dipakai jalur yang juga
 * dipakai situs kick.com. Kuncinya pernah diganti (Oktober 2026); bila ditolak, kunci terbaru diminta ke Kick.
 */
let pusher = { key: '34bf7a0ff419a2a775b9', cluster: 'us2' }
const CHANNEL_URL = 'https://kick.com/api/v2/channels/'
const REALTIME_URL = 'https://web.kick.com/api/v1/realtime/connection'
const FETCH_TIMEOUT_MS = 12_000
const REFRESH_MS = 60_000

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
const viaChromium: Fetch = (url, init) => net.fetch(url, init)

export function kickParts(text: string): { text: string; parts?: ChatPart[] } {
  const parts: ChatPart[] = []
  let at = 0
  for (const m of text.matchAll(/\[emote:(\d+):([^\]]*)\]/g)) {
    if (m.index > at) parts.push({ t: 'text', v: text.slice(at, m.index) })
    parts.push({ t: 'emoji', url: `https://files.kick.com/emotes/${m[1]}/fullsize`, alt: m[2] || 'emote' })
    at = m.index + m[0].length
  }
  if (!parts.length) return { text }
  if (at < text.length) parts.push({ t: 'text', v: text.slice(at) })
  return { text: parts.map((p) => (p.t === 'text' ? p.v : p.alt)).join(''), parts }
}

const ROLES: [string, Role][] = [['broadcaster', 'host'], ['moderator', 'mod'], ['vip', 'vip'], ['subscriber', 'sub'], ['founder', 'sub']]

export class KickService extends ChatSocket {
  protected readonly platform = 'kick'
  protected readonly ping = '{"event":"pusher:ping","data":{}}'
  private room = 0
  private channelId = 0
  private refresh: NodeJS.Timeout | null = null
  private offlineHits = 0
  private keyAsked = false

  constructor(
    source: string,
    private fetch: Fetch = viaChromium,
    private url?: string
  ) {
    super(source)
  }

  /** Angka saja = ID chatroom, cadangan bila Kick menolak pencarian channel */
  protected parse(input: string): string | null {
    const name = input.match(/kick\.com\/(?:popout\/)?([\w-]+)/i)?.[1] ?? input.replace(/^@/, '')
    return /^[\w-]{2,40}$/.test(name) ? name.toLowerCase().replace(/_/g, '-') : null
  }

  protected reset(): void {
    this.room = this.channelId = this.offlineHits = 0
    this.keyAsked = false
  }

  protected async prepare(): Promise<string> {
    if (!this.room && /^\d+$/.test(this.channel)) this.room = Number(this.channel)
    if (!this.room) {
      const info = await this.lookup()
      if (!info.livestream) throw new ChatError('offline', 'Channel ini sedang tidak live.')
      this.room = Number(info.chatroom?.id) || 0
      this.channelId = Number(info.id) || 0
      if (!this.room) throw new ChatError('error', 'Chat channel ini tidak bisa dibaca.')
      this.label = String(info.user?.username || this.channel)
      this.readLive(info.livestream)
    }
    return this.url ?? `wss://ws-${pusher.cluster}.pusher.com/app/${pusher.key}?protocol=7&client=js&version=8.4.0&flash=false`
  }

  private async lookup(): Promise<any> {
    let res: Response
    let body: any
    try {
      res = await this.fetch(CHANNEL_URL + this.channel, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      body = await res.json().catch(() => null)
    } catch {
      throw new ChatError('error', 'Kick tidak bisa dibuka dari internet ini. Bila kick.com juga tidak terbuka di browser, provider kamu memblokirnya.')
    }
    if (res.status === 404) throw new ChatError('error', 'Channel Kick tidak ditemukan. Periksa namanya.')
    if (!res.ok || !body?.chatroom) throw new ChatError('error', `Kick menolak permintaan (kode ${res.status}). Coba lagi beberapa menit lagi.`)
    return body
  }

  private readLive(live: any): void {
    this.title = String(live?.session_title ?? '').slice(0, 120)
    if (Number.isFinite(live?.viewer_count)) this.setViewers(live.viewer_count)
  }

  /** Minta kunci chat terbaru; dipanggil hanya bila kunci yang ada ditolak */
  private async askKey(): Promise<void> {
    try {
      const res = await this.fetch(REALTIME_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ capabilities: { accepted_providers: [{ provider: 'pusher' }] } }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      const list: any[] = (await res.json())?.data?.connections ?? []
      const c = list.find((x) => x?.provider === 'pusher')?.credentials
      // Dipakai untuk menyusun alamat, jadi isinya diperiksa dulu
      if (/^\w{10,40}$/.test(c?.app_key) && /^[\w-]{2,12}$/.test(c?.cluster)) {
        pusher = { key: c.app_key, cluster: c.cluster }
        return this.drop('kunci chat Kick diperbarui')
      }
    } catch {
      /* ditangani di bawah */
    }
    this.fail(new ChatError('error', 'Kick mengubah sistem chat-nya. Periksa pembaruan aplikasi.'))
  }

  protected onOpen(): void {}

  protected onConnected(): void {
    this.keyAsked = false
    if (this.channelId) this.refresh = setInterval(() => void this.poll(), REFRESH_MS)
  }

  protected onClosed(): void {
    if (this.refresh) clearInterval(this.refresh)
    this.refresh = null
  }

  /** Jumlah penonton tidak dikirim lewat chat, jadi diambil berkala. Sekaligus mengetahui live sudah berakhir. */
  private async poll(): Promise<void> {
    const timer = this.refresh
    const info = await this.lookup().catch(() => null)
    if (!info || timer !== this.refresh) return
    this.offlineHits = info.livestream ? 0 : this.offlineHits + 1
    if (info.livestream) this.readLive(info.livestream)
    else if (this.offlineHits >= 2) this.fail(new ChatError('ended', 'Live telah berakhir.'))
  }

  protected onMessage(raw: string): void {
    const m = JSON.parse(raw)
    const event = String(m.event ?? '').replace(/^App\\Events\\/, '')
    const d = typeof m.data === 'string' ? JSON.parse(m.data || '{}') : (m.data ?? {})

    if (event === 'pusher:ping') return this.send('{"event":"pusher:pong","data":{}}')
    if (event === 'pusher:pong') return
    if (event === 'pusher:connection_established') {
      const channels = [`chatrooms.${this.room}.v2`, `chatroom_${this.room}`]
      if (this.channelId) channels.push(`channel_${this.channelId}`)
      for (const channel of channels) this.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel } }))
      return
    }
    if (event === 'pusher_internal:subscription_succeeded') return this.ready()
    if (event === 'pusher:error') {
      if (d.code >= 4000 && d.code < 4100 && !this.keyAsked) {
        this.keyAsked = true
        void this.askKey()
      } else if (d.code) this.fail(new Error(`pusher ${d.code}: ${d.message}`))
      return
    }

    const handler = this.events[event]
    this.count(event, !!handler, raw)
    handler?.(d)
  }

  private readonly events: Record<string, (d: any) => void> = {
    ChatMessageEvent: (d) => {
      const nick = String(d.sender?.username ?? '')
      if (!nick || !d.content || this.isDuplicate(d.id)) return
      const types = new Set((d.sender.identity?.badges ?? []).map((b: any) => b?.type))
      const msg = kickParts(String(d.content))
      // Lewat ID chatroom biasanya karena Kick diblokir. Gambar emote-nya ikut terblokir, jadi dipakai namanya saja.
      if (!this.channelId) delete msg.parts
      this.pushChat({ user: String(d.sender.id ?? nick), nick, ...msg, role: ROLES.find(([type]) => types.has(type))?.[1] })
    },
    SubscriptionEvent: (d) => {
      if (d.username) this.pushSpecial(d.username, d.username, 'Subscribe', Number(d.months) > 1 ? `berlangganan ${Number(d.months)} bulan` : 'mulai berlangganan')
    },
    GiftedSubscriptionsEvent: (d) => {
      const to: unknown[] = Array.isArray(d.gifted_usernames) ? d.gifted_usernames : []
      const nick = String(d.gifter_username || 'Anonim')
      if (to.length) this.pushSpecial(nick, nick, 'Hadiah sub', to.length === 1 ? `menghadiahkan langganan ke ${to[0]}` : `menghadiahkan ${to.length} langganan`)
    },
    StreamHostEvent: (d) => {
      if (d.host_username) this.pushSpecial(d.host_username, d.host_username, 'Host', `datang bersama ${Number(d.number_viewers) || 0} penonton`)
    },
    KicksGifted: (d) => {
      const nick = String(d.sender?.username ?? '')
      if (!nick || !d.gift || this.isDuplicate(d.gift_transaction_id)) return
      this.pushGift({ user: String(d.sender.id ?? nick), nick, gift: `${d.gift.name || 'Gift'} (${Number(d.gift.amount) || 0} Kicks)`, count: 1 })
    }
  }
}
