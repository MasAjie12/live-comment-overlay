import type { Batch, ChatItem, ChatPart, ConnState, Diag, EventItem, EventKind, GiftItem, Stats } from '../shared/types'
import { isBusy } from '../shared/sources'
import { convertTikTokEmoji } from '../shared/tiktokEmoji'
import { publishBatch, publishStatus } from './bus'
import { loadSettings } from './settings'

const MAX_PENDING_CHATS = 500
const MAX_PENDING_EVENTS = 20
const FLUSH_MS = 250
const SEEN_CAP = 100_000
/** msgId terakhir yang diingat untuk membuang pesan ganda (riwayat dikirim ulang setiap kali menyambung) */
const MSG_ID_CAP = 5000

/** Percobaan otomatis saat Connect pertama: pengambilan room ID TikTok sering gagal sesaat */
const FIRST_TRIES = 3
const MAX_ATTEMPTS = 40
const MAX_RETRY_DELAY_MS = 60_000
/** Berapa kali "tidak live" berturut-turut saat menyambung ulang sebelum live dianggap benar-benar berakhir */
const MAX_OFFLINE_HITS = 8
const OFFLINE_RETRY_MS = 15_000
/** Koneksi dianggap stabil setelah selama ini; baru saat itu hitungan percobaan direset */
const STABLE_MS = 60_000
/** Tanpa satu pun pesan selama ini berarti koneksi macet (TikTok mengirim data tiap beberapa detik) */
const STALL_MS = 60_000
const WATCH_EVERY_MS = 5_000
const NO_DATA_WARN_MS = 15_000
/** ControlAction.STREAM_SUSPENDED: siaran terhenti sementara, bukan berakhir */
const STREAM_SUSPENDED = 4

type Kind = 'chat' | 'emote' | 'question' | 'gift' | 'like' | 'roomUser' | 'member' | 'social'

/** Nama pesan protobuf dari TikTok -> jenis event */
const KIND_OF: Record<string, Kind> = {
  WebcastChatMessage: 'chat',
  WebcastEmoteChatMessage: 'emote',
  WebcastQuestionNewMessage: 'question',
  WebcastGiftMessage: 'gift',
  WebcastLikeMessage: 'like',
  WebcastRoomUserSeqMessage: 'roomUser',
  WebcastMemberMessage: 'member',
  WebcastSocialMessage: 'social'
}

function normalizeUsername(input: string): string {
  let u = (input || '').trim()
  const m = u.match(/tiktok\.com\/@([^/?#\s]+)/i)
  if (m) u = m[1]
  return u.replace(/^@+/, '').trim()
}

function friendlyError(e: any): { state: ConnState; message: string; retry?: boolean } {
  const text = `${e?.name ?? ''} ${e?.message ?? e ?? ''}`
  if (/UserOffline|offline|not live|LIVE has ended|isn't online|is not online|not currently live/i.test(text))
    return { state: 'offline', message: 'Akun ini sedang tidak live.' }
  if (/rate.?limit|429|too many/i.test(text))
    return { state: 'error', message: 'Terlalu banyak permintaan. Tunggu beberapa menit lalu coba lagi, atau isi API key di Pengaturan.' }
  if (/retrieve room id|SIGI_STATE|captcha/i.test(text))
    return {
      state: 'error',
      retry: true,
      message: 'TikTok belum memberikan data live akun ini. Periksa username dan pastikan akunnya sedang live, lalu coba lagi sebentar lagi.'
    }
  if (/not found|doesn't exist|does not exist|user_not_found|invalid.*(user|username)/i.test(text))
    return { state: 'error', message: 'Username tidak ditemukan. Periksa penulisannya.' }
  if (/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|network|timeout|fetch failed/i.test(text))
    return { state: 'error', retry: true, message: 'Tidak ada koneksi internet atau TikTok tidak bisa dijangkau.' }
  return { state: 'error', retry: true, message: `Gagal terhubung: ${String(e?.message ?? e).slice(0, 120)}` }
}

/** Ambil string pertama yang tidak kosong dari daftar nama field kandidat */
function firstString(d: any, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = d?.[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return undefined
}

/** Ambil angka pertama yang valid (mendukung number, bigint, dan string angka) */
function firstNum(d: any, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = d?.[k]
    if (v === undefined || v === null || v === '') continue
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

/** URL pertama yang bisa ditampilkan dari objek gambar TikTok. Format HEIC dilewati karena tidak didukung Chromium. */
function imageUrl(img: any): string | undefined {
  const usable = (x: unknown): x is string => typeof x === 'string' && /^https?:\/\//i.test(x) && !/\.heic/i.test(x)
  for (const list of [[img], img?.urlList, img?.urls, img?.url, img?.urlListList]) {
    const pick = Array.isArray(list) ? list.find(usable) : undefined
    if (pick) return pick.replace(/^http:/i, 'https:')
  }
  return undefined
}

/**
 * Cari URL foto profil. Pesan terdecode memakai avatarThumb/avatarMedium/avatarLarge
 * (daftar URL di `urlList`), sedangkan format lain memakai profilePicture.
 */
function avatarOf(d: any): string | undefined {
  const u = d?.user ?? d
  const imgs = [u?.avatarThumb, u?.avatarMedium, u?.avatarLarge, u?.profilePicture, d?.profilePicture]
  for (const img of imgs) {
    const url = imageUrl(img)
    if (url) return url
  }
  const flat = d?.profilePictureUrl
  return typeof flat === 'string' && /^https?:\/\//i.test(flat) ? flat : undefined
}

/** String id yang valid; nilai kosong dan "0" (default protobuf) dianggap tidak ada */
const validId = (v: unknown): string => {
  const s = v === undefined || v === null ? '' : String(v)
  return s && s !== '0' ? s : ''
}
const firstText = (...vals: unknown[]): string => {
  for (const v of vals) if (typeof v === 'string' && v.trim()) return v.trim()
  return ''
}

function userOf(d: any) {
  const u = d?.user
  // Pesan terdecode memakai user.id, pesan bertipe memakai user.userId
  const user = firstText(u?.uniqueId, u?.displayId, d?.uniqueId)
  const id = validId(u?.userId) || validId(u?.id) || validId(d?.userId) || user
  const nick = firstText(u?.nickname, d?.nickname) || user
  return { id, user, nick, avatar: avatarOf(d) }
}

/** Ubah number/bigint/string/objek Long ({low, high}) menjadi number */
const toNum = (n: unknown): number => {
  if (n && typeof n === 'object') {
    const o = n as any
    if (typeof o.toNumber === 'function') return o.toNumber()
    if (typeof o.low === 'number') return (o.high ?? 0) * 4294967296 + (o.low >>> 0)
  }
  return Number(n)
}

const validLevel = (n: unknown): number | undefined => {
  const v = toNum(n)
  return Number.isInteger(v) && v >= 1 && v <= 200 ? v : undefined
}

/** badgeSceneType 8 = USER_GRADE (badge level gifter). Bisa berupa angka atau nama enum. */
const isGradeBadge = (b: any): boolean => {
  const t = b?.sceneType ?? b?.badgeSceneType ?? b?.scene
  return t === 8 || t === '8' || /USER_GRADE/i.test(String(t ?? ''))
}

/**
 * Ambil level gifter dari data user. Skema field bisa berbeda antar versi library,
 * jadi beberapa lokasi dicoba berurutan. `source` dicatat di Diagnostik.
 */
function giftLevelOf(d: any): { level?: number; source?: string } {
  const u = d?.user ?? d

  // 1) Field langsung
  const direct: Array<[string, unknown]> = [
    ['user.payGrade.level', u?.payGrade?.level],
    ['user.gifterLevel', u?.gifterLevel],
    ['gifterLevel', d?.gifterLevel],
    ['user.userGrade.level', u?.userGrade?.level]
  ]
  for (const [source, v] of direct) {
    const level = validLevel(v)
    if (level) return { level, source }
  }

  // 2) Dari daftar badge: cari badge bertipe USER_GRADE
  for (const key of ['badges', 'badgeList', 'userBadges', 'badgeImageList']) {
    for (const holder of [u, d]) {
      const list = holder?.[key]
      if (!Array.isArray(list)) continue
      for (const b of list) {
        if (!isGradeBadge(b)) continue
        const cands = [
          b?.privilegeLogExtra?.level,
          b?.level,
          b?.combine?.str,
          b?.text?.defaultPattern,
          b?.str
        ]
        for (const c of cands) {
          const m = String(c ?? '').match(/\d+/)
          const level = m ? validLevel(m[0]) : undefined
          if (level) return { level, source: `${holder === u ? 'user.' : ''}${key}[USER_GRADE]` }
        }
      }
    }
  }
  return {}
}

/** Angka level dari satu badge (urutan lokasi sama dengan level gifter) */
function badgeLevelOf(b: any): number | undefined {
  const cands = [b?.privilegeLogExtra?.level, b?.level, b?.combine?.str, b?.text?.defaultPattern, b?.str]
  for (const c of cands) {
    const m = String(c ?? '').match(/\d+/)
    const level = m ? validLevel(m[0]) : undefined
    if (level) return level
  }
  return undefined
}

/** Badge team (fans club): sceneType 10 (FANS), atau nama enum / gambar yang menyebut fans club */
const isTeamBadge = (b: any): boolean => {
  const t = b?.sceneType ?? b?.badgeSceneType ?? b?.scene
  if (t === 10 || t === '10' || /FANS|FAN_?CLUB|TEAM/i.test(String(t ?? ''))) return true
  const img = String(b?.image?.urlList?.[0] ?? b?.combine?.icon?.urlList?.[0] ?? '')
  return /fans?_?club/i.test(img)
}

/**
 * Ambil level team (fans club, ikon hati) dari data user. Lokasi yang dicoba berurutan:
 * 1) user.fansClub.data.level, lalu user.fansClub.preferData[*].level
 * 2) daftar badge: badge bertipe FANS (sceneType 10), level dibaca seperti level gifter
 * Nama field belum terverifikasi pada semua live; `source` dan contoh struktur dicatat di Diagnostik.
 */
function teamLevelOf(d: any): { level?: number; source?: string } {
  const u = d?.user ?? d
  const fc = u?.fansClub
  const cands: Array<[string, any]> = [
    ['user.fansClub.data', fc?.data],
    ['user.fansClub', fc]
  ]
  if (fc?.preferData && typeof fc.preferData === 'object') {
    for (const v of Object.values(fc.preferData)) cands.push(['user.fansClub.preferData', v])
  }
  for (const [source, data] of cands) {
    const level = validLevel(data?.level)
    if (level) return { level, source }
  }
  for (const key of ['badgeList', 'badges', 'userBadges']) {
    for (const holder of [u, d]) {
      const list = holder?.[key]
      if (!Array.isArray(list)) continue
      for (const b of list) {
        if (!isTeamBadge(b)) continue
        const level = badgeLevelOf(b)
        if (level) return { level, source: `${holder === u ? 'user.' : ''}${key}[FANS]` }
      }
    }
  }
  return {}
}

/** URL gambar emote (emote kustom kreator) dari satu elemen field `emotes`, hanya https */
function emoteImage(e: any): string | undefined {
  const cands = [e?.emote?.image?.imageUrl, e?.emote?.image?.urlList?.[0], e?.image?.imageUrl, e?.image?.urlList?.[0], e?.imageUrl]
  for (const u of cands) {
    if (typeof u !== 'string' || !/^(https?:)?\/\//i.test(u)) continue
    return u.startsWith('//') ? `https:${u}` : u.replace(/^http:/i, 'https:')
  }
  return undefined
}

interface BuiltChat {
  text: string
  parts?: ChatPart[]
  codes: number
  converted: number
  unknown: string[]
  emoteCount: number
}

/**
 * Susun isi komentar TikTok: kode emoji bawaan [xxx] diganti emoji Unicode, dan emote bergambar
 * (field `emotes`) disisipkan sebagai gambar pada posisinya (index).
 */
function buildChat(raw: string, emotes: any): BuiltChat {
  const items: { at: number; url: string; alt: string }[] = []
  if (Array.isArray(emotes)) {
    for (const e of emotes) {
      const url = emoteImage(e)
      if (!url) continue
      const pos = e?.index ?? e?.placeInComment
      const at = pos === undefined ? NaN : toNum(pos)
      items.push({
        at: Number.isFinite(at) ? Math.max(0, Math.min(at, raw.length)) : raw.length,
        url,
        alt: String(e?.emote?.emoteId ?? e?.emoteId ?? '')
      })
    }
  }
  items.sort((a, b) => a.at - b.at)

  const agg = { codes: 0, converted: 0, unknown: [] as string[] }
  const conv = (s: string): string => {
    const r = convertTikTokEmoji(s)
    agg.codes += r.codes
    agg.converted += r.converted
    agg.unknown.push(...r.unknown)
    return r.text
  }
  if (!items.length) return { text: conv(raw), ...agg, emoteCount: 0 }

  const parts: ChatPart[] = []
  let text = ''
  const addText = (s: string): void => {
    if (!s) return
    const c = conv(s)
    text += c
    const last = parts[parts.length - 1]
    if (last && last.t === 'text') last.v += c
    else parts.push({ t: 'text', v: c })
  }
  let pos = 0
  for (const it of items) {
    addText(raw.slice(pos, it.at))
    pos = it.at
    parts.push({ t: 'emoji', url: it.url, alt: it.alt })
  }
  addText(raw.slice(pos))
  return { text: text.trim(), parts, ...agg, emoteCount: items.length }
}

const emptyDiag = (): Omit<Diag, 'state'> => ({
  wsMessages: 0,
  events: {},
  fields: {},
  notif: {},
  chat: { received: 0, shown: 0, duplicate: 0, empty: 0, undecoded: 0 },
  reconnects: 0
})

/** Memuat library saat dibutuhkan saja agar RAM saat idle tetap kecil. Bisa diganti di pengujian. */
const loadConnector = async (): Promise<any> => (await import('tiktok-live-connector')).TikTokLiveConnection

/** Akun yang sedang dipantau -> Source.id, supaya satu live tidak tersambung dua kali */
const activeUsers = new Map<string, string>()

export class TikTokService {
  private conn: any = null
  private flushTimer: NodeJS.Timeout | null = null
  private reconnectTimer: NodeJS.Timeout | null = null
  private watchdog: NodeJS.Timeout | null = null
  private connectedAt = 0
  private lastFrameAt = 0
  private everConnected = false
  private offlineHits = 0
  private roomId = ''
  private msgIds = new Set<string>()
  private runId = 0
  private seq = 0
  private attempts = 0
  private manualStop = true
  private noDataWarned = false
  private username = ''
  private state: ConnState = 'idle'

  private chats: ChatItem[] = []
  private gifts: GiftItem[] = []
  private events: EventItem[] = []
  private joined = new Set<string>()
  private stats: Stats = { viewers: 0, totalViewers: 0, likes: 0 }
  private statsDirty = false
  private seen = new Set<string>()
  private diag = emptyDiag()
  private giftMap = new Map<number, { name: string; diamonds: number; image?: string }>()

  constructor(
    private source: string,
    private loadLib: () => Promise<any> = loadConnector
  ) {}

  /* ---------- API publik ---------- */

  async connect(input: string): Promise<void> {
    const username = normalizeUsername(input)
    if (!username) {
      this.setStatus('error', 'Masukkan username TikTok terlebih dahulu.')
      return
    }
    const owner = activeUsers.get(username.toLowerCase())
    if (owner && owner !== this.source) {
      this.setStatus('error', 'Akun ini sudah tersambung di baris lain.')
      return
    }
    this.cancelReconnect()
    this.teardown()
    this.resetData()
    this.username = username
    this.manualStop = false
    this.attempts = 0
    this.offlineHits = 0
    this.everConnected = false
    this.roomId = ''
    await this.start()
  }

  /** Dipanggil saat komputer bangun dari sleep: koneksi lama pasti sudah mati */
  onResume(): void {
    if (this.state === 'connected') this.dropAndReconnect('komputer bangun dari sleep')
  }

  disconnect(): void {
    this.manualStop = true
    this.cancelReconnect()
    this.teardown()
    this.setStatus('idle')
  }

  dispose(): void {
    this.manualStop = true
    this.cancelReconnect()
    this.teardown()
  }

  getDiag(): Diag {
    return {
      state: this.state,
      ...this.diag,
      events: { ...this.diag.events },
      fields: { ...this.diag.fields },
      notif: { ...this.diag.notif },
      chat: { ...this.diag.chat },
      emoji: this.diag.emoji && { ...this.diag.emoji, unknown: { ...this.diag.emoji.unknown } },
      team: this.diag.team && { ...this.diag.team, samples: [...this.diag.team.samples], badgeSamples: [...this.diag.team.badgeSamples] }
    }
  }

  /* ---------- Koneksi ---------- */

  private async start(): Promise<void> {
    const myRun = ++this.runId
    if (this.everConnected) this.setStatus('reconnecting', `Menyambung ulang (percobaan ${this.attempts})…`)
    else this.setStatus('connecting', this.attempts ? `Mencoba lagi (${this.attempts + 1}/${FIRST_TRIES})…` : undefined)

    try {
      const Ctor = await this.loadLib()
      if (!Ctor) throw new Error('Library tiktok-live-connector tidak dikenali')
      if (myRun !== this.runId) return

      const opts: Record<string, unknown> = {}
      const key = loadSettings().signApiKey || process.env.EULER_API_KEY
      if (key) opts.signApiKey = key
      const c = new Ctor(this.username, opts)
      this.conn = c
      this.bind(c, myRun)

      // Saat menyambung ulang, pakai room ID yang sudah diketahui: mengambilnya lagi lambat dan sering gagal.
      // Setelah dua kali gagal, room ID dicari ulang karena host mungkin memulai live baru.
      const known = this.everConnected && this.attempts <= 2 && this.roomId ? this.roomId : undefined
      const st = await c.connect(known)
      if (myRun !== this.runId) {
        try { void Promise.resolve(c.disconnect()).catch(() => undefined) } catch { /* */ }
        return
      }
      this.roomId = st?.roomId ? String(st.roomId) : ''
      this.diag.roomId = this.roomId || undefined
      if (this.everConnected) this.diag.reconnects++
      this.everConnected = true
      this.offlineHits = 0
      this.noDataWarned = false
      this.connectedAt = this.lastFrameAt = Date.now()
      this.setStatus('connected')
      this.startFlush()
      this.startWatchdog()
    } catch (e: any) {
      if (myRun !== this.runId) return
      console.error('[tiktok] gagal connect:', e?.message ?? e)
      this.diag.lastError = String(e?.message ?? e).slice(0, 200)
      this.teardown()
      const f = friendlyError(e)
      if (!this.everConnected) {
        if (f.retry && this.attempts + 1 < FIRST_TRIES) {
          this.attempts++
          this.setStatus('connecting', `Belum berhasil, mencoba lagi (${this.attempts + 1}/${FIRST_TRIES})…`)
          this.retryIn(2500)
        } else this.setStatus(f.state, f.message)
        return
      }
      if (f.state === 'offline') return this.waitForHost()
      this.scheduleReconnect()
    }
  }

  private bind(c: any, myRun: number): void {
    const alive = () => myRun === this.runId
    // Setiap handler dibungkus agar error di dalamnya tidak hilang diam-diam
    const on = (target: any, name: string, fn: (...a: any[]) => void) =>
      target.on(name, (...a: any[]) => {
        if (!alive()) return
        try {
          fn(...a)
        } catch (e: any) {
          this.diag.lastError = `${name}: ${String(e?.message ?? e).slice(0, 160)}`
          console.error(`[tiktok] handler ${name}`, e)
        }
      })

    on(c, 'websocketData', () => {
      this.diag.wsMessages++
      this.lastFrameAt = Date.now()
    })

    // Komentar yang gagal didecode dilewati library tanpa pemberitahuan; hitung agar terlihat di Diagnostik
    on(c, 'websocketConnected', (ws: any) => {
      if (typeof ws?.on !== 'function') return
      on(ws, 'protoMessageFetchResult', (r: any) => {
        for (const m of r?.messages ?? []) {
          if (m?.method === 'WebcastChatMessage' && !m.decodedData) this.diag.chat.undecoded++
        }
      })
    })

    // Semua pesan diambil dari satu sumber (decodedData), jadi tidak ada pesan yang tertukar atau terlewat
    on(c, 'decodedData', (name: any, data: any) => {
      const k = String(name)
      const ev = this.diag.events
      if (k in ev) ev[k]++
      else if (Object.keys(ev).length < 40) ev[k] = 1
      const kind = KIND_OF[k]
      if (!kind) return
      const d = data?.data ?? data
      if (this.isDuplicate(d)) {
        if (kind === 'chat') this.diag.chat.duplicate++
        return
      }
      this.recordFields(kind, d)
      if (kind === 'chat') this.recordBadgeShape(d)
      this.extract(kind, d)
    })

    on(c, 'streamEnd', (info: any) => {
      if (toNum(info?.action) === STREAM_SUSPENDED) {
        this.flush()
        this.teardown()
        this.waitForHost()
        return
      }
      this.finish()
    })

    on(c, 'disconnected', () => {
      if (!this.manualStop && this.state === 'connected') this.dropAndReconnect('koneksi ditutup TikTok')
    })

    on(c, 'error', (e: any) => {
      const msg = e?.info ?? e?.exception?.message ?? e?.message ?? String(e)
      this.diag.lastError = `error: ${String(msg).slice(0, 180)}`
      console.error('[tiktok] error event', msg)
    })
  }

  /** True bila pesan dengan msgId yang sama sudah pernah diproses */
  private isDuplicate(d: any): boolean {
    const id = validId(d?.common?.msgId)
    if (!id) return false
    if (this.msgIds.has(id)) return true
    this.msgIds.add(id)
    if (this.msgIds.size > MSG_ID_CAP) this.msgIds.delete(this.msgIds.values().next().value as string)
    return false
  }

  private pushChat(d: any, raw: string, emotes: any): void {
    this.diag.chat.received++
    const built = buildChat(raw, emotes)
    let { text, parts } = built
    if (!text && !parts) {
      // Emote tanpa gambar yang bisa dibaca tetap ditampilkan, bukan dibuang
      if (!Array.isArray(emotes) || !emotes.length) {
        this.diag.chat.empty++
        return
      }
      text = '[emote]'
    }
    this.noteEmoji(built, emotes)
    const u = userOf(d)
    this.markSeen(u.id)
    const lv = giftLevelOf(d)
    const team = teamLevelOf(d)
    this.noteTeam(d?.user ?? d, team)
    this.probeLevel(d)
    if (lv.level && !this.diag.levelSource) this.diag.levelSource = lv.source
    this.chats.push({ id: ++this.seq, platform: 'tiktok', user: u.user, nick: u.nick || u.user || 'Penonton', text, parts, avatar: u.avatar, level: lv.level, team: team.level })
    this.diag.chat.shown++
    if (this.chats.length > MAX_PENDING_CHATS) this.chats.splice(0, this.chats.length - MAX_PENDING_CHATS)
  }

  private pushGift(d: any): void {
    this.recordFields('gift.gift', d?.gift)
    const g = d?.gift ?? d?.giftDetails
    const type = firstNum(g, ['type', 'giftType']) ?? firstNum(d, ['giftType'])
    const repeatEnd = d?.repeatEnd === true || toNum(d?.repeatEnd) === 1
    // type 1 = gift beruntun (streak): tampilkan hanya saat streak selesai
    if (type === 1 && !repeatEnd) return
    const u = userOf(d)
    this.markSeen(u.id)
    const count = Number(d?.repeatCount ?? 1) || 1
    const giftId = Number(d?.giftId ?? g?.id)
    const cached = this.giftMap.get(giftId)
    const name =
      firstString(g, ['name', 'giftName', 'describe']) ??
      firstString(d, ['giftName']) ??
      cached?.name ??
      `Gift #${Number.isFinite(giftId) ? giftId : '?'}`
    const per = firstNum(g, ['diamondCount', 'diamond_count']) ?? firstNum(d, ['diamondCount']) ?? cached?.diamonds ?? 0
    const image = imageUrl(g?.image) ?? imageUrl(g?.icon) ?? imageUrl(g?.giftImage) ?? cached?.image
    // simpan nama untuk pesan berikutnya yang tidak membawa detail gift
    if (Number.isFinite(giftId) && firstString(g, ['name', 'giftName']) && this.giftMap.size < 2000) {
      this.giftMap.set(giftId, { name, diamonds: per, image })
    }
    this.gifts.push({ id: ++this.seq, user: u.user, nick: u.nick || u.user, gift: name, count, diamonds: per * count, avatar: u.avatar, image })
    if (this.gifts.length > 30) this.gifts.splice(0, this.gifts.length - 30)
  }

  private extract(kind: Kind, d: any): void {
    switch (kind) {
      case 'chat':
        return this.pushChat(d, firstString(d, ['content', 'comment', 'text']) ?? '', d?.emotes)
      case 'emote':
        return this.pushChat(d, '', d?.emoteList ?? (d?.emote ? [d.emote] : []))
      case 'question': {
        const q = d?.data ?? d?.questionDetails
        return this.pushChat({ user: q?.user }, firstString(q, ['content', 'questionText']) ?? '', undefined)
      }
      case 'gift':
        return this.pushGift(d)
      case 'like': {
        const total = firstNum(d, ['totalLikeCount', 'total_like_count', 'totalLikes', 'total'])
        const inc = firstNum(d, ['likeCount', 'like_count', 'count'])
        if (total === undefined && inc === undefined) return
        if (total !== undefined && total > 0) this.stats.likes = Math.max(this.stats.likes, total)
        else if (inc) this.stats.likes += inc
        this.markSeen(userOf(d).id)
        this.statsDirty = true
        return
      }
      case 'roomUser': {
        const v = firstNum(d, ['viewerCount', 'viewer_count', 'total', 'onlineCount'])
        const tu = firstNum(d, ['totalUser', 'total_user', 'totalViewerCount', 'totalViewers'])
        if (v === undefined && tu === undefined) return
        if (v !== undefined) {
          this.stats.viewers = v
          if (v > this.stats.totalViewers) this.stats.totalViewers = v
        }
        if (tu !== undefined && tu > this.stats.totalViewers) this.stats.totalViewers = tu
        this.statsDirty = true
        return
      }
      case 'social': {
        const u = userOf(d)
        const act = toNum(d?.action)
        const key = String(d?.common?.displayText?.key ?? d?.displayType ?? '')
        this.probeSocial(act, key)
        let ev: EventKind | undefined
        if (/follow/i.test(key) || act === 1) ev = 'follow'
        else if (/share/i.test(key) || act === 3) ev = 'share'
        if (!ev) return
        this.markSeen(u.id)
        this.pushEvent(ev, u)
        return
      }
      case 'member': {
        const mu = userOf(d)
        const id = mu.id
        const mc = firstNum(d, ['memberCount', 'member_count'])
        if (!id && mc === undefined) return
        this.markSeen(id)
        // Notifikasi "bergabung": hanya sekali per user, abaikan pesan keluar
        const act = d?.action
        const left = toNum(act) === 2 || /LEAVE|EXIT/i.test(String(act ?? ''))
        const jkey = id || (mu.nick ? `n:${mu.nick}` : '')
        if (!left && jkey) {
          if (this.joined.has(jkey)) this.bump('join-duplikat')
          else if (this.joined.size < SEEN_CAP) {
            this.joined.add(jkey)
            this.pushEvent('join', mu)
          }
        }
        if (mc !== undefined && mc > 0) {
          this.stats.viewers = mc
          if (mc > this.stats.totalViewers) this.stats.totalViewers = mc
          this.statsDirty = true
        }
        return
      }
    }
  }

  /** Catat statistik emoji untuk Diagnostik: kode yang belum dikenal dan contoh isi field emotes */
  private noteEmoji(b: BuiltChat, emotes: any): void {
    const e =
      this.diag.emoji ?? (this.diag.emoji = { withCode: 0, converted: 0, unknown: {}, withEmotes: 0, emoteSamples: [] })
    if (b.codes) e.withCode++
    e.converted += b.converted
    for (const name of b.unknown) {
      if (e.unknown[name] !== undefined || Object.keys(e.unknown).length < 40) e.unknown[name] = (e.unknown[name] ?? 0) + 1
    }
    if (Array.isArray(emotes) && emotes.length) {
      e.withEmotes++
      if (e.emoteSamples.length < 3) {
        try {
          e.emoteSamples.push(
            JSON.stringify(emotes[0], (_k, v) => (typeof v === 'bigint' ? v.toString() : v)).slice(0, 300)
          )
        } catch {
          /* abaikan */
        }
      }
    }
  }

  private bump(key: string): void {
    const n = this.diag.notif ?? (this.diag.notif = {})
    n[key] = (n[key] ?? 0) + 1
  }

  private pushEvent(kind: EventKind, u: { user: string; nick: string; avatar?: string }): void {
    let nick = u.nick || u.user
    if (!nick) {
      // follow/share tanpa nama tetap ditampilkan; join tanpa nama dilewati
      if (kind === 'join') return this.bump('join-tanpa-nama')
      nick = 'Seseorang'
    }
    this.bump(kind)
    this.events.push({ id: ++this.seq, kind, user: u.user, nick, avatar: u.avatar })
    if (this.events.length > MAX_PENDING_EVENTS) this.events.splice(0, this.events.length - MAX_PENDING_EVENTS)
  }

  /** Probe diagnostik: contoh nilai action dan kunci pesan sosial (bukan data pribadi) */
  private probeSocial(act: number, key: string): void {
    const entry = `action=${Number.isFinite(act) ? act : '?'} key=${key.slice(0, 40) || '-'}`
    const list = this.diag.socialProbe ? this.diag.socialProbe.split(' ; ') : []
    if (list.length < 6 && !list.includes(entry)) {
      list.push(entry)
      this.diag.socialProbe = list.join(' ; ')
    }
  }

  /** Catat statistik badge team untuk Diagnostik: jumlah yang terbaca dan contoh struktur fansClub (tanpa gambar) */
  private noteTeam(u: any, t: { level?: number; source?: string }): void {
    const e = this.diag.team ?? (this.diag.team = { withTeam: 0, samples: [], badgeSamples: [] })
    if (t.level) {
      e.withTeam++
      if (!e.source) e.source = t.source
    }
    this.noteBadges(u, e)
    const fc = u?.fansClub
    if (!fc || typeof fc !== 'object' || e.samples.length >= 4) return
    const data = fc?.data && typeof fc.data === 'object' ? fc.data : fc
    const pick = (k: string): unknown => {
      const v = data?.[k]
      return v !== null && typeof v === 'object' ? (typeof (v as any).toNumber === 'function' ? toNum(v) : '[obj]') : v
    }
    const sample = JSON.stringify({
      keys: Object.keys(fc).slice(0, 8),
      dataKeys: Object.keys(data ?? {}).slice(0, 12),
      clubName: pick('clubName'),
      level: pick('level'),
      status: pick('userFansClubStatus')
    }).slice(0, 300)
    if (!e.samples.includes(sample)) e.samples.push(sample)
  }

  /** Contoh badge selain level gifter (sceneType, tipe tampilan, dan lokasi angka) untuk mencari badge team */
  private noteBadges(u: any, e: NonNullable<Diag['team']>): void {
    if (e.badgeSamples.length >= 5) return
    for (const key of ['badgeList', 'badges']) {
      const list = u?.[key]
      if (!Array.isArray(list)) continue
      for (const b of list) {
        if (isGradeBadge(b) || e.badgeSamples.length >= 5) continue
        const scene = b?.sceneType ?? b?.badgeSceneType ?? b?.scene
        const img = String(b?.image?.urlList?.[0] ?? b?.combine?.icon?.urlList?.[0] ?? '')
        const sample = [
          `scene=${String(scene)}`,
          `display=${String(b?.displayType)}`,
          `extraLevel=${String(b?.privilegeLogExtra?.level ?? '')}`,
          `level=${String(b?.level ?? '')}`,
          `combineStr=${String(b?.combine?.str ?? '')}`,
          `str=${String(b?.str ?? '')}`,
          `text=${String(b?.text?.defaultPattern ?? '').slice(0, 40)}`,
          `img=${img.split('?')[0].split('/').slice(-2).join('/')}`,
          `terbaca=${isTeamBadge(b) ? String(badgeLevelOf(b) ?? 'tidak') : 'bukan badge team'}`
        ].join(' ')
        if (!e.badgeSamples.includes(sample)) e.badgeSamples.push(sample)
      }
    }
  }

  /** Probe diagnostik: tipe nilai payGrade.level dan daftar sceneType badge (angka saja, bukan data pribadi) */
  private probeLevel(d: any): void {
    const u = d?.user ?? d
    const raw = u?.payGrade?.level
    const scenes = new Set<string>(this.diag.sceneTypes ? this.diag.sceneTypes.split(',') : [])
    for (const key of ['badgeList', 'badges']) {
      const list = u?.[key]
      if (Array.isArray(list)) for (const b of list) scenes.add(String(b?.sceneType ?? b?.badgeSceneType ?? '?'))
    }
    if (scenes.size <= 15) this.diag.sceneTypes = [...scenes].join(',')
    if (raw !== undefined && (!this.diag.levelRaw || toNum(raw) > 0)) {
      this.diag.levelRaw = `${typeof raw}:${typeof raw === 'object' ? JSON.stringify(raw) : String(raw)}`
    }
  }

  /** Catat NAMA field (bukan isi) dari user dan badge agar mudah dicocokkan jika level tidak terbaca */
  private recordBadgeShape(d: any): void {
    const u = d?.user ?? d
    this.recordFields('chat.user', u)
    for (const key of ['badges', 'badgeList', 'userBadges', 'badgeImageList']) {
      const list = u?.[key] ?? d?.[key]
      if (Array.isArray(list) && list.length) {
        this.recordFields(`chat.${key}[0]`, list[0])
        const grade = list.find(isGradeBadge)
        if (grade) this.recordFields(`chat.${key}[USER_GRADE]`, grade)
      }
    }
    if (u?.payGrade) this.recordFields('chat.payGrade', u.payGrade)
    if (u?.avatarThumb && typeof u.avatarThumb === 'object') this.recordFields('chat.avatarThumb', u.avatarThumb)
  }

  private recordFields(label: string, d: any): void {
    const f = this.diag.fields
    if (label in f || Object.keys(f).length >= 24) return
    f[label] = Object.keys(d ?? {}).slice(0, 30)
  }

  /** Awasi koneksi: peringatkan bila belum ada data, dan sambung ulang bila koneksi macet tanpa terputus */
  private startWatchdog(): void {
    this.stopWatchdog()
    this.watchdog = setInterval(() => {
      if (this.state !== 'connected') return
      const now = Date.now()
      if (now - this.lastFrameAt > STALL_MS) return this.dropAndReconnect('tidak ada data masuk')
      if (now - this.connectedAt > STABLE_MS) this.attempts = 0
      if (!this.noDataWarned && !this.diag.wsMessages && now - this.connectedAt > NO_DATA_WARN_MS) {
        this.noDataWarned = true
        this.setStatus('connected', 'Terhubung, tetapi TikTok belum mengirim data. Bila berlanjut, isi API key di Pengaturan > Koneksi.')
      }
    }, WATCH_EVERY_MS)
  }

  private stopWatchdog(): void {
    if (this.watchdog) {
      clearInterval(this.watchdog)
      this.watchdog = null
    }
  }

  private markSeen(id: string): void {
    if (!id || this.seen.has(id) || this.seen.size >= SEEN_CAP) return
    this.seen.add(id)
    if (this.seen.size > this.stats.totalViewers) {
      this.stats.totalViewers = this.seen.size
      this.statsDirty = true
    }
  }

  private dropAndReconnect(reason: string): void {
    this.diag.lastError = `Terputus: ${reason}`
    this.flush()
    this.teardown()
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    this.attempts += 1
    if (this.attempts > MAX_ATTEMPTS) {
      this.setStatus('error', 'Koneksi terputus. Klik Hubungkan untuk mencoba lagi.')
      return
    }
    const delay = Math.min(2000 * 2 ** (this.attempts - 1), MAX_RETRY_DELAY_MS)
    this.setStatus('reconnecting', `Terputus. Mencoba lagi dalam ${Math.round(delay / 1000)} detik…`)
    this.retryIn(delay)
  }

  /** Live terhenti: bisa jadi host hanya terputus sebentar, jadi ditunggu beberapa saat sebelum dinyatakan berakhir */
  private waitForHost(): void {
    this.roomId = ''
    if (++this.offlineHits > MAX_OFFLINE_HITS) return this.finish()
    this.setStatus('reconnecting', 'Live terhenti. Menunggu host kembali…')
    this.retryIn(OFFLINE_RETRY_MS)
  }

  private finish(): void {
    this.manualStop = true
    this.flush()
    this.teardown()
    this.setStatus('ended', 'Live telah berakhir.')
  }

  private retryIn(ms: number): void {
    this.cancelReconnect()
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.manualStop) void this.start()
    }, ms)
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private teardown(): void {
    this.runId++
    this.stopFlush()
    this.stopWatchdog()
    const c = this.conn
    this.conn = null
    if (c) {
      try { c.removeAllListeners?.() } catch { /* */ }
      try { void Promise.resolve(c.disconnect?.()).catch(() => undefined) } catch { /* */ }
    }
  }

  private resetData(): void {
    this.chats = []
    this.gifts = []
    this.events = []
    this.joined = new Set()
    this.stats = { viewers: 0, totalViewers: 0, likes: 0 }
    this.statsDirty = false
    this.seen = new Set()
    this.diag = emptyDiag()
    this.msgIds = new Set()
    this.noDataWarned = false
  }

  /* ---------- Kirim ke renderer (dibatch) ---------- */

  private startFlush(): void {
    this.stopFlush()
    this.flushTimer = setInterval(() => this.flush(), FLUSH_MS)
  }

  private stopFlush(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer)
      this.flushTimer = null
    }
  }

  private flush(): void {
    if (!this.chats.length && !this.gifts.length && !this.events.length && !this.statsDirty) return
    const batch: Batch = {
      source: this.source,
      platform: 'tiktok',
      chats: this.chats,
      gifts: this.gifts,
      events: this.events,
      stats: this.statsDirty ? { ...this.stats } : undefined
    }
    this.chats = []
    this.gifts = []
    this.events = []
    this.statsDirty = false
    publishBatch(batch)
    // data akhirnya masuk: hapus peringatan "belum ada data"
    if (this.noDataWarned && this.state === 'connected') {
      this.noDataWarned = false
      this.setStatus('connected')
    }
  }

  private setStatus(state: ConnState, message?: string): void {
    this.state = state
    for (const [user, owner] of activeUsers) if (owner === this.source) activeUsers.delete(user)
    if (isBusy(state)) activeUsers.set(this.username.toLowerCase(), this.source)
    publishStatus({ source: this.source, platform: 'tiktok', state, message, username: this.username })
  }
}
