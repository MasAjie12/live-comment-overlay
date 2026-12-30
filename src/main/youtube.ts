import { publishBatch, publishStatus } from './bus'
import type { Batch, ChatItem, ChatPart, ConnState, PaidInfo, Stats } from '../shared/types'

const MAX_PENDING_CHATS = 500
const FLUSH_MS = 250
const MAX_ATTEMPTS = 40
const SEEN_CAP = 100_000
const FETCH_TIMEOUT_MS = 10_000
const REFRESH_MS = 60_000
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

/** Video tertentu (link / ID), atau channel yang dicari live-nya (@handle / channel ID) */
type Target = { kind: 'video'; id: string } | { kind: 'channel'; path: string }

class LiveError extends Error {
  constructor(
    public code: 'offline' | 'taken' | 'notfound' | 'nochat',
    message: string
  ) {
    super(message)
  }
}

/** Terima: link watch/live/shorts/youtu.be, video ID 11 karakter, @handle, link channel, atau channel ID (UC...) */
function parseTarget(input: string): Target | null {
  const s = (input || '').trim()
  if (!s) return null

  const v = s.match(/(?:[?&]v=|youtu\.be\/|youtube\.com\/(?:live|shorts|embed|video)\/)([\w-]{11})(?![\w-])/i)
  if (v) return { kind: 'video', id: v[1] }

  const h = s.match(/youtube\.com\/(@[\w.\-]+)/i)
  if (h) return { kind: 'channel', path: h[1] }
  const c = s.match(/youtube\.com\/channel\/(UC[\w-]{22})/i)
  if (c) return { kind: 'channel', path: `channel/${c[1]}` }

  if (/^UC[\w-]{22}$/.test(s)) return { kind: 'channel', path: `channel/${s}` }
  if (/^[\w-]{11}$/.test(s) && !s.startsWith('@')) return { kind: 'video', id: s }
  if (/^@?[\w.\-]{3,40}$/.test(s)) return { kind: 'channel', path: `@${s.replace(/^@+/, '')}` }
  return null
}

/**
 * Cari video live yang sedang berjalan di sebuah channel lewat halaman /live.
 * Halaman itu mengarahkan ke video live jika ada (canonical = watch?v=ID).
 */
async function findLiveVideo(path: string): Promise<string | null> {
  const res = await fetch(`https://www.youtube.com/${path}/live`, {
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'en-US,en;q=0.9',
      // melewati halaman persetujuan cookie (mis. di Eropa)
      Cookie: 'CONSENT=YES+1; SOCS=CAI'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  })
  if (res.status === 404) throw new LiveError('notfound', 'channel not found')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const html = await res.text()
  const canon = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)
  if (!canon) return null
  return /"isLiveNow":true|"isLive":true/.test(html) ? canon[1] : null
}

function friendlyError(e: any): { state: ConnState; message: string } {
  if (e instanceof LiveError) {
    if (e.code === 'offline') return { state: 'offline', message: 'Channel atau video ini sedang tidak live.' }
    if (e.code === 'taken') return { state: 'error', message: 'Live ini sudah tersambung di baris lain. Untuk live kedua di channel yang sama, tempel link videonya.' }
    if (e.code === 'nochat') return { state: 'error', message: 'Live chat dimatikan atau tidak tersedia untuk live ini.' }
    return { state: 'error', message: 'Channel atau video tidak ditemukan. Periksa link atau handle-nya.' }
  }
  const text = `${e?.name ?? ''} ${e?.message ?? e ?? ''}`
  if (/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|network|timeout|timed out|fetch failed|aborted/i.test(text))
    return { state: 'error', message: 'Tidak ada koneksi internet atau YouTube tidak bisa dijangkau.' }
  if (/private|unavailable|members.?only|sign in|age/i.test(text))
    return { state: 'error', message: 'Video ini privat, dibatasi umur, atau khusus member, sehingga tidak bisa dibaca.' }
  return { state: 'error', message: `Gagal terhubung ke YouTube: ${String(e?.message ?? e).slice(0, 120)}` }
}

/** Ambil teks dari string atau objek Text milik youtubei.js (toString() mengembalikan teksnya) */
function str(x: unknown): string {
  if (x === undefined || x === null) return ''
  if (typeof x === 'string') return x.trim()
  const o = x as any
  if (typeof o.text === 'string') return o.text.trim()
  if (typeof o.toString === 'function') {
    const s = String(o.toString())
    if (s !== '[object Object]') return s.trim()
  }
  return ''
}

/** Ubah "1.234", "1,2K", "1,2 rb", "3.4M", atau angka biasa menjadi number; undefined jika tidak ada angka */
function parseCount(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : undefined
  const s = str(v).toLowerCase()
  const m = s.match(/(\d[\d.,]*)\s*(k|m|rb|jt)?(?![a-z])/)
  if (!m) return undefined
  if (m[2]) {
    const n = parseFloat(m[1].replace(',', '.'))
    if (!Number.isFinite(n)) return undefined
    return Math.round(n * (m[2] === 'k' || m[2] === 'rb' ? 1e3 : 1e6))
  }
  const n = Number(m[1].replace(/[.,]/g, ''))
  return Number.isFinite(n) ? n : undefined
}

/** URL gambar emoji kustom (pilih yang >= 32px, atau yang terbesar), hanya https */
function emojiImage(img: any): string | undefined {
  const list: any[] = Array.isArray(img)
    ? img
    : Array.isArray(img?.thumbnails)
      ? img.thumbnails
      : Array.isArray(img?.sources)
        ? img.sources
        : []
  const pick = list.find((t) => (t?.width ?? 0) >= 32) ?? list[list.length - 1]
  let url = pick?.url
  if (typeof url !== 'string') return undefined
  if (url.startsWith('//')) url = `https:${url}`
  url = url.replace(/^http:/i, 'https:')
  return /^https:\/\//i.test(url) ? url : undefined
}

/**
 * Baca isi pesan YouTube per potongan (runs). Emoji Unicode menjadi teks biasa; emoji kustom channel
 * (yang id-nya berupa kode seperti "UCxxx/yyy") diganti gambar. `text` selalu terisi sebagai cadangan
 * (emoji kustom diganti shortcut-nya, mis. ":nama:"); `parts` hanya ada bila memuat gambar.
 */
function readMessage(x: any): { text: string; parts?: ChatPart[] } {
  const runs = x?.runs
  if (!Array.isArray(runs) || runs.length === 0) return { text: str(x) }
  const parts: ChatPart[] = []
  let text = ''
  let hasImage = false
  const addText = (v: string): void => {
    if (!v) return
    text += v
    const last = parts[parts.length - 1]
    if (last && last.t === 'text') last.v += v
    else parts.push({ t: 'text', v })
  }
  for (const r of runs) {
    const e = r?.emoji
    if (!e) {
      addText(String(r?.text ?? ''))
      continue
    }
    const id = String(e.emoji_id ?? r?.text ?? '')
    const shortcut = String(e.shortcuts?.[0] ?? '')
    const custom =
      e.is_custom === true || e.is_custom_emoji === true || e.isCustomEmoji === true || /[A-Za-z]{2,}|\//.test(id)
    if (!custom) {
      addText(id || shortcut)
      continue
    }
    const url = emojiImage(e.image)
    if (url) {
      hasImage = true
      parts.push({ t: 'emoji', url, alt: shortcut })
      text += shortcut
    } else {
      addText(shortcut)
    }
  }
  return { text: text.trim(), parts: hasImage ? parts : undefined }
}

/** Jumlah penonton saat ini dari halaman video (primary_info), untuk live yang sedang berjalan */
function watchingFrom(info: any): number | undefined {
  const vc = info?.primary_info?.view_count
  return parseCount(vc?.original_view_count) ?? parseCount(vc?.view_count)
}

/** Nama tipe item chat yang kemungkinan gift YouTube (Jewels / Crystal / item virtual) */
const GIFT_TYPE = /gift|jewel|crystal|virtual|product/i

/** Teks dari view model YouTube (objek { content, styleRuns }) atau string / Text biasa */
function viewText(x: any): string {
  if (typeof x?.content === 'string') return x.content.trim()
  return str(x)
}

/**
 * Ambil teks, nominal, dan gambar dari item chat bertipe gift.
 * - GiftMessageView (gift Jewels / Crystal, terlihat di Diagnostik): teks di `text.content` ("sent 100"),
 *   nama di `author_name.content`, ikon gift di `gift_image.sources`.
 * - Tipe gift lain: nama field dicoba satu per satu (belum terverifikasi).
 */
function giftOf(item: any): { msg: { text: string; parts?: ChatPart[] }; amount?: string; image?: string } {
  const cands = [
    item?.message,
    item?.header_primary_text,
    item?.header?.primary_text,
    item?.header_subtext,
    item?.header?.subtext,
    item?.primary_text,
    item?.text,
    item?.description
  ]
  let msg: { text: string; parts?: ChatPart[] } = { text: '' }
  for (const c of cands) {
    const m = readMessage(c)
    if (m.text || m.parts) {
      msg = m
      break
    }
  }
  if (!msg.text && !msg.parts) {
    const t = viewText(item?.text) || str(item?.gift_image_a11y_label)
    if (t) msg = { text: t }
  }
  const vm = viewText(item?.text)
  const label = str(item?.gift_image_a11y_label)
  const amount =
    str(item?.purchase_amount) ||
    str(item?.amount) ||
    str(item?.price) ||
    // "sent 100" -> 100. Label a11y memuat nama (bisa berisi angka), jadi hanya angka di ujung yang diambil
    vm.match(/\d[\d.,]*/)?.[0] ||
    label.match(/(\d[\d.,]*)\s*$/)?.[1] ||
    undefined
  // Gambar gift (mis. Crystal), atau gambar pengumuman gift membership
  return { msg, amount, image: bigImage(item?.gift_image) ?? bigImage(item?.header?.image) ?? bigImage(item?.image) }
}

/** Gambar gift / sticker: ukuran yang cukup tajam (>= 72px), atau yang terbesar */
function bigImage(img: any): string | undefined {
  const list: any[] = [img, img?.thumbnails, img?.sources].find(Array.isArray) ?? []
  const byWidth = [...list].sort((a, b) => (a?.width ?? 0) - (b?.width ?? 0))
  return emojiImage([byWidth.find((t) => (t?.width ?? 0) >= 72) ?? byWidth[byWidth.length - 1]])
}

function avatarOf(author: any): string | undefined {
  const url = author?.thumbnails?.[0]?.url
  if (typeof url !== 'string') return undefined
  if (url.startsWith('//')) return `https:${url}`
  return /^https?:\/\//i.test(url) ? url.replace(/^http:/i, 'https:') : undefined
}

/**
 * Telusuri objek (kedalaman terbatas) dan daftar semua field yang namanya mengandung
 * view/count/watch/total/like/concurrent beserta nilainya. Dipakai untuk laporan diagnostik
 * agar terlihat field mana yang benar-benar dikirim YouTube.
 */
function scanKeys(
  root: unknown,
  rootName: string,
  maxDepth = 6,
  maxHits = 60,
  KEY: RegExp = /view|count|watch|total|like|concurrent/i
): string[] {
  const out: string[] = []
  const seen = new WeakSet<object>()
  const walk = (v: any, path: string, depth: number): void => {
    if (out.length >= maxHits || v === null || typeof v !== 'object' || seen.has(v) || depth > maxDepth) return
    seen.add(v)
    const entries: [string, any][] = Array.isArray(v)
      ? v.slice(0, 10).map((x, i) => [String(i), x] as [string, any])
      : Object.entries(v)
    for (const [k, val] of entries) {
      if (out.length >= maxHits) return
      if (val === null || val === undefined || typeof val === 'function') continue
      const p = `${path}.${k}`
      if (typeof val === 'object') {
        if (KEY.test(p)) {
          const t = str(val)
          if (t) {
            out.push(`${p} = ${JSON.stringify(t.slice(0, 80))}`)
            continue
          }
        }
        walk(val, p, depth + 1)
      } else if (KEY.test(p)) {
        out.push(`${p} = ${JSON.stringify(typeof val === 'string' ? val.slice(0, 80) : val)}`)
      }
    }
  }
  try {
    walk(root, rootName, 0)
  } catch (e: any) {
    out.push(`(scan error: ${String(e?.message ?? e).slice(0, 80)})`)
  }
  return out
}

interface DebugInfo {
  videoId: string
  basicKeys: string[]
  basicHits: string[]
  primaryHits: string[]
  mdCount: number
  mdFirst: string[]
  mdLast: string[]
  series: { t: string; viewers?: number; likes?: number; raw?: string }[]
  refreshLog: string[]
  emojiSamples: string[]
  mdShape: string
  mdWithViews: number
  actionTypes: Record<string, number>
  itemTypes: Record<string, number>
  unknownSamples: string[]
  actionSamples: string[]
}

const emptyDebug = (): DebugInfo => ({
  videoId: '',
  basicKeys: [],
  basicHits: [],
  primaryHits: [],
  mdCount: 0,
  mdFirst: [],
  mdLast: [],
  series: [],
  refreshLog: [],
  emojiSamples: [],
  mdShape: '',
  mdWithViews: 0,
  actionTypes: {},
  itemTypes: {},
  unknownSamples: [],
  actionSamples: []
})

/** Video yang sedang dipantau -> Source.id, supaya satu live tidak tersambung dua kali */
const activeVideos = new Map<string, string>()
/**
 * ID item chat -> Source.id. YouTube bisa memakai satu chat untuk dua siaran (mis. live biasa dan vertikal), dan mengirim
 * ulang riwayat chat setiap kali menyambung; item yang sudah tampil tidak ditampilkan lagi.
 */
const shownItems = new Map<string, string>()
const SHOWN_CAP = 20_000

export class YouTubeService {
  private chat: any = null
  private flushTimer: NodeJS.Timeout | null = null
  private reconnectTimer: NodeJS.Timeout | null = null
  private runId = 0
  private seq = 0
  private attempts = 0
  private manualStop = true
  private target: Target | null = null
  private label = ''
  private title = ''
  private state: ConnState = 'idle'

  private chats: ChatItem[] = []
  private stats: Stats = { viewers: 0, totalViewers: 0, likes: 0 }
  private statsDirty = false
  private seen = new Set<string>()
  /** nama -> foto profil, untuk item gift yang tidak membawa foto */
  private avatars = new Map<string, string>()
  private debug: DebugInfo = emptyDebug()

  // Total penayangan & like YouTube tidak dikirim real time; diambil ulang berkala
  private yt: any = null
  private videoId = ''
  private refreshTimer: NodeJS.Timeout | null = null
  private refreshing = false
  private ytTotal: number | undefined
  private peak = 0
  private lastMdViewersAt = 0
  private viewersSource: 'metadata' | 'halaman' | '-' = '-'

  constructor(private source: string) {}

  /* ---------- API publik ---------- */

  async connect(input: string): Promise<void> {
    const target = parseTarget(input)
    if (!target) {
      this.setStatus('error', 'Masukkan link live, video ID, atau @handle YouTube.')
      return
    }
    this.cancelReconnect()
    this.teardown()
    this.resetData()
    this.target = target
    this.label = ''
    this.title = ''
    this.manualStop = false
    this.attempts = 0
    await this.start(false)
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

  /** Laporan teks untuk diagnostik: field angka apa saja yang dikirim YouTube */
  getReport(): string {
    const d = this.debug
    const lines: string[] = []
    lines.push(`Status: ${this.state} | video: ${d.videoId || '-'} | channel: ${this.label || '-'}`)
    lines.push(`Stats terbaca: penonton ${this.stats.viewers}, total ${this.stats.totalViewers}${this.ytTotal === undefined ? ' (perkiraan)' : ''}, like ${this.stats.likes}`)
    lines.push(
      `Sumber total: view_count YouTube=${this.ytTotal ?? 'tidak ada'} | puncak penonton=${this.peak} | akun unik berkomentar=${this.seen.size}`
    )
    const ago = this.lastMdViewersAt ? `${Math.round((Date.now() - this.lastMdViewersAt) / 1000)} dtk lalu` : 'belum pernah'
    lines.push(`Sumber penonton: ${this.viewersSource} (angka penonton terakhir dari metadata-update: ${ago})`)
    lines.push(`metadata-update diterima: ${d.mdCount}, di antaranya berisi jumlah penonton: ${d.mdWithViews}`)
    lines.push('')
    lines.push(`[basic_info] keys: ${d.basicKeys.join(', ') || '-'}`)
    for (const h of d.basicHits) lines.push(h)
    lines.push('')
    lines.push('[primary_info]')
    for (const h of d.primaryHits) lines.push(h)
    if (!d.primaryHits.length) lines.push('(tidak ada field angka)')
    lines.push('')
    lines.push(`[metadata-update bentuk] ${d.mdShape || '(belum ada)'}`)
    lines.push('[metadata-update pertama]')
    for (const h of d.mdFirst) lines.push(h)
    if (!d.mdFirst.length) lines.push('(belum ada)')
    lines.push('')
    lines.push('[metadata-update terbaru]')
    for (const h of d.mdLast) lines.push(h)
    if (!d.mdLast.length) lines.push('(belum ada)')
    lines.push('')
    lines.push('[riwayat jam | penonton | like | teks view_count]')
    for (const r of d.series) lines.push(`${r.t} | ${r.viewers ?? '-'} | ${r.likes ?? '-'} | ${r.raw || '-'}`)
    if (!d.series.length) lines.push('(belum ada)')
    lines.push('')
    lines.push('[tipe aksi chat yang diterima]')
    for (const [k, v] of Object.entries(d.actionTypes)) lines.push(`${k}: ${v}`)
    if (!Object.keys(d.actionTypes).length) lines.push('(belum ada)')
    lines.push('')
    lines.push('[contoh aksi chat selain pesan biasa]')
    for (const r of d.actionSamples) lines.push(r)
    if (!d.actionSamples.length) lines.push('(tidak ada)')
    lines.push('')
    lines.push('[tipe item chat yang diterima]')
    for (const [k, v] of Object.entries(d.itemTypes)) lines.push(`${k}: ${v}`)
    if (!Object.keys(d.itemTypes).length) lines.push('(belum ada)')
    lines.push('')
    lines.push('[contoh item chat yang tidak dikenal]')
    for (const r of d.unknownSamples) lines.push(r)
    if (!d.unknownSamples.length) lines.push('(tidak ada)')
    lines.push('')
    lines.push('[contoh emoji mentah]')
    for (const r of d.emojiSamples) lines.push(r)
    if (!d.emojiSamples.length) lines.push('(belum ada komentar beremoji)')
    lines.push('')
    lines.push(`[pembaruan total/like tiap ${REFRESH_MS / 1000} detik]`)
    for (const r of d.refreshLog) lines.push(r)
    if (!d.refreshLog.length) lines.push('(belum ada)')
    return lines.join('\n')
  }

  /* ---------- Koneksi ---------- */

  private async start(isRetry: boolean): Promise<void> {
    const myRun = ++this.runId
    this.setStatus(
      isRetry ? 'reconnecting' : 'connecting',
      isRetry ? `Menyambung ulang (percobaan ${this.attempts})…` : undefined
    )

    try {
      const t = this.target!
      const videoId = t.kind === 'video' ? t.id : await this.resolveLive(t.path)
      if (myRun !== this.runId) return
      const owner = activeVideos.get(videoId)
      if (owner && owner !== this.source) throw new LiveError('taken', 'already connected')
      activeVideos.set(videoId, this.source)

      // Dimuat saat dibutuhkan saja agar RAM saat idle tetap kecil
      const mod: any = await import('youtubei.js')
      const Innertube = mod.Innertube ?? mod.default?.Innertube
      if (!Innertube) throw new Error('Library youtubei.js tidak dikenali')
      // retrieve_player: false = tidak mengunduh JS player (hanya dibutuhkan untuk memutar video)
      const yt = await Innertube.create({ retrieve_player: false })
      if (myRun !== this.runId) return

      const info: any = await yt.getInfo(videoId)
      if (myRun !== this.runId) return
      const basic = info?.basic_info
      if (!basic?.is_live) throw new LiveError('offline', 'not live')

      this.debug.videoId = videoId
      this.debug.basicKeys = Object.keys(basic).slice(0, 60)
      this.debug.basicHits = scanKeys(basic, 'basic_info')
      this.debug.primaryHits = scanKeys(info?.primary_info, 'primary_info')

      let chat: any
      try {
        chat = info.getLiveChat()
      } catch {
        throw new LiveError('nochat', 'live chat unavailable')
      }

      this.label = str(basic.channel?.name) || str(basic.author) || ''
      this.title = str(basic.title).slice(0, 120)
      const seedLikes = parseCount(basic.like_count)
      if (seedLikes !== undefined) {
        this.stats.likes = seedLikes
        this.statsDirty = true
      }
      this.yt = yt
      this.videoId = videoId
      this.ytTotal = parseCount(basic.view_count)
      // Jumlah penonton awal dari halaman video, agar tidak 0 sambil menunggu metadata-update
      const watching0 = watchingFrom(info)
      if (watching0 !== undefined) this.setViewers(watching0, 'halaman')
      this.recomputeTotal()

      this.chat = chat
      this.bind(chat, myRun)
      chat.start()

      this.attempts = 0
      this.setStatus('connected')
      this.startFlush()
      this.startRefresh(myRun)
    } catch (e: any) {
      if (myRun !== this.runId) return
      console.error('[youtube] gagal connect:', e)
      this.teardown()
      const f = friendlyError(e)
      if (isRetry && f.state !== 'offline' && !this.manualStop) {
        this.scheduleReconnect()
        return
      }
      this.setStatus(f.state, f.message)
    }
  }

  private async resolveLive(path: string): Promise<string> {
    const id = await findLiveVideo(path)
    if (!id) throw new LiveError('offline', 'channel not live')
    return id
  }

  private bind(chat: any, myRun: number): void {
    // Setiap handler dibungkus agar error di dalamnya tidak hilang diam-diam
    const on = (name: string, fn: (...a: any[]) => void) =>
      chat.on(name, (...a: any[]) => {
        if (myRun !== this.runId) return
        try {
          fn(...a)
        } catch (e: any) {
          console.error(`[youtube] handler ${name}`, e)
        }
      })

    on('chat-update', (action: any) => {
      const at = String(action?.type ?? 'unknown')
      if (at === 'AddChatItemAction') {
        this.countType(this.debug.actionTypes, at)
        this.addItem(action.item)
      } else {
        this.noteAction('chat', at, action)
      }
    })

    // Panel, banner, polling, dsb. Gift yang tidak lewat pesan chat bisa saja muncul di sini
    on('ui-update', (action: any) => this.noteAction('ui', String(action?.type ?? 'unknown'), action))

    on('metadata-update', (md: any) => {
      const views = md?.views
      const d = this.debug
      d.mdCount += 1
      if (d.mdCount === 1) d.mdFirst = scanKeys(md, 'md')
      if (d.mdCount % 6 === 0) d.mdLast = scanKeys(md, 'md')
      if (d.mdCount === 1 || d.mdCount % 6 === 0) {
        d.mdShape = `typeof=${typeof md} ctor=${md?.constructor?.name ?? '-'} keys=[${Object.keys(md ?? {}).join(',')}]`
      }
      const v = parseCount(views?.original_view_count) ?? parseCount(views?.extra_short_view_count) ?? parseCount(views?.view_count)
      if (v !== undefined) {
        d.mdWithViews += 1
        this.lastMdViewersAt = Date.now()
        this.setViewers(v, 'metadata')
      }
      const likes = md?.likes
      const l = parseCount(likes?.default_text) ?? parseCount(likes?.toggled_text)
      d.series.push({ t: new Date().toTimeString().slice(0, 8), viewers: v, likes: l, raw: str(views?.view_count).slice(0, 40) })
      if (d.series.length > 12) d.series.shift()
      if (l !== undefined) {
        this.stats.likes = l
        this.statsDirty = true
      }
    })

    on('end', () => {
      this.manualStop = true
      this.flush()
      this.teardown()
      this.setStatus('ended', 'Live telah berakhir.')
    })

    on('error', (e: any) => {
      console.error('[youtube] error event', e)
      if (this.manualStop) return
      // Library berhenti polling saat error; sambung ulang dari awal
      this.flush()
      this.teardown()
      this.scheduleReconnect()
    })
  }

  private addItem(item: any): void {
    const type = String(item?.type ?? '')
    this.countType(this.debug.itemTypes, type || 'unknown')
    const itemId = str(item?.id)
    if (itemId) {
      if (shownItems.has(itemId)) return
      shownItems.set(itemId, this.source)
      if (shownItems.size > SHOWN_CAP) shownItems.delete(shownItems.keys().next().value as string)
    }
    let msg: { text: string; parts?: ChatPart[] } = { text: '' }
    let paid: PaidInfo | undefined

    if (type === 'LiveChatTextMessage') {
      msg = readMessage(item.message)
    } else if (type === 'LiveChatPaidMessage') {
      msg = readMessage(item.message)
      paid = { kind: 'superchat', amount: str(item.purchase_amount) || undefined }
    } else if (type === 'LiveChatPaidSticker') {
      paid = { kind: 'sticker', amount: str(item.purchase_amount) || undefined, image: bigImage(item.sticker) }
    } else if (type === 'LiveChatMembershipItem') {
      msg = item.header_subtext?.runs?.length ? readMessage(item.header_subtext) : readMessage(item.header_primary_text)
      paid = { kind: 'member' }
    } else {
      // Jenis item lain: catat untuk diagnostik. Yang namanya mirip gift (Jewels / Crystal) ditampilkan bila
      // ada teks atau nominal yang bisa dibaca; selain itu (pesan sistem, polling, dsb.) diabaikan.
      this.noteUnknownItem(type, item)
      if (!GIFT_TYPE.test(type)) return
      const g = giftOf(item)
      if (!g.msg.text && !g.msg.parts && !g.amount && !g.image) return
      msg = g.msg
      paid = { kind: 'gift', amount: g.amount, image: g.image }
    }
    if (!msg.text && !msg.parts && !paid) return
    this.sampleEmoji(item.message ?? item.header_subtext)

    const a = item.author
    // Gift membership menyimpan nama dan foto pembelinya di `header`
    const nick = str(a?.name) || viewText(item?.author_name) || viewText(item?.header?.author_name) || 'Penonton'
    const user = str(a?.id) || str(item?.author_external_channel_id) || nick
    // Item gift tidak selalu membawa foto; dipakai foto dari komentar orang yang sama
    const avatar =
      avatarOf(a) ?? emojiImage(item?.author_photo) ?? emojiImage(item?.author_avatar) ?? emojiImage(item?.header?.author_photo) ?? this.avatars.get(nick)
    if (avatar && a && (this.avatars.has(nick) || this.avatars.size < 5000)) this.avatars.set(nick, avatar)
    this.markSeen(user)
    this.chats.push({ id: ++this.seq, platform: 'youtube', user, nick, text: msg.text, parts: msg.parts, avatar, paid })
    if (this.chats.length > MAX_PENDING_CHATS) this.chats.splice(0, this.chats.length - MAX_PENDING_CHATS)
  }

  private markSeen(id: string): void {
    if (!id || this.seen.has(id) || this.seen.size >= SEEN_CAP) return
    this.seen.add(id)
    this.recomputeTotal()
  }

  /** Catat aksi chat selain pesan biasa (ticker, banner, panel): jumlahnya dan contoh isinya */
  private noteAction(source: 'chat' | 'ui', type: string, action: any): void {
    const sub = action?.item?.type ? `>${String(action.item.type)}` : ''
    const key = `${source === 'ui' ? 'ui:' : ''}${type}${sub}`
    this.countType(this.debug.actionTypes, key)
    const d = this.debug
    if (d.actionSamples.length >= 8 || d.actionSamples.some((s) => s.startsWith(`${key}:`))) return
    const hits = scanKeys(action, 'action', 6, 30, /gift|jewel|crystal|amount|purchase|price|product|virtual|sticker|text|header|message|name|item/i)
    d.actionSamples.push(`${key}: ${hits.join(' ; ') || '(tidak ada field yang cocok)'}`.slice(0, 800))
  }

  private countType(map: Record<string, number>, key: string): void {
    if (map[key] !== undefined || Object.keys(map).length < 40) map[key] = (map[key] ?? 0) + 1
  }

  /** Simpan contoh isi item chat yang tidak dikenal (field bernama gift/jewel/crystal/harga/teks, dsb.) */
  private noteUnknownItem(type: string, item: any): void {
    const d = this.debug
    if (d.unknownSamples.length >= 6 || d.unknownSamples.some((s) => s.startsWith(`${type}:`))) return
    const hits = scanKeys(item, 'item', 5, 25, /gift|jewel|crystal|amount|purchase|price|product|virtual|sticker|text|header|message|name/i)
    d.unknownSamples.push(`${type}: ${hits.join(' ; ') || '(tidak ada field yang cocok)'}`.slice(0, 700))
  }

  /** Simpan beberapa contoh struktur emoji mentah untuk laporan diagnostik */
  private sampleEmoji(m: any): void {
    if (this.debug.emojiSamples.length >= 3 || !Array.isArray(m?.runs)) return
    for (const r of m.runs) {
      if (!r?.emoji) continue
      try {
        this.debug.emojiSamples.push(JSON.stringify(r.emoji).slice(0, 320))
      } catch {
        /* abaikan */
      }
      if (this.debug.emojiSamples.length >= 3) return
    }
  }

  /**
   * "Total" = total penayangan dari YouTube (basic_info.view_count, diperbarui tiap REFRESH_MS).
   * Jika field itu tidak tersedia, dipakai perkiraan: puncak penonton atau jumlah akun unik yang berkomentar.
   * Tidak pernah lebih kecil dari jumlah penonton saat ini.
   */
  private recomputeTotal(): void {
    // Total penayangan tidak mungkin lebih kecil dari puncak penonton atau jumlah akun unik yang pernah
    // berkomentar. Jika angka dari YouTube lebih rendah dari batas bawah itu (tertinggal / belum
    // menyertakan semua penonton), batas bawah yang dipakai.
    const floor = Math.max(this.peak, this.seen.size, this.stats.viewers)
    const total = Math.max(this.ytTotal ?? 0, floor)
    if (total !== this.stats.totalViewers) {
      this.stats.totalViewers = total
      this.statsDirty = true
    }
  }

  private setViewers(v: number, source: 'metadata' | 'halaman'): void {
    this.viewersSource = source
    this.stats.viewers = v
    if (v > this.peak) this.peak = v
    this.statsDirty = true
    this.recomputeTotal()
  }

  private startRefresh(myRun: number): void {
    this.stopRefresh()
    this.refreshTimer = setInterval(() => void this.refreshInfo(myRun), REFRESH_MS)
  }

  private stopRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer)
      this.refreshTimer = null
    }
  }

  /** Ambil ulang info video untuk memperbarui total penayangan dan like */
  private async refreshInfo(myRun: number): Promise<void> {
    if (this.refreshing || myRun !== this.runId || !this.yt || !this.videoId) return
    this.refreshing = true
    const stamp = new Date().toTimeString().slice(0, 8)
    try {
      // getInfo (bukan getBasicInfo): hanya getInfo yang membawa data like dari halaman video
      const info: any = await this.yt.getInfo(this.videoId)
      if (myRun !== this.runId) return
      const basic = info?.basic_info
      const total = parseCount(basic?.view_count)
      const likes =
        parseCount(basic?.like_count) ?? parseCount(info?.primary_info?.menu?.top_level_buttons?.[0]?.like_count)
      const dTotal = total !== undefined && this.ytTotal !== undefined ? total - this.ytTotal : undefined
      const dLikes = likes !== undefined ? likes - this.stats.likes : undefined
      // Cadangan jumlah penonton: bila metadata-update tidak membawa angka penonton (>90 detik), pakai angka halaman
      const watching = basic?.is_live ? watchingFrom(info) : undefined
      if (watching !== undefined && Date.now() - this.lastMdViewersAt > 90_000) this.setViewers(watching, 'halaman')
      if (total !== undefined) this.ytTotal = total
      if (likes !== undefined && likes !== this.stats.likes) {
        this.stats.likes = likes
        this.statsDirty = true
      }
      this.recomputeTotal()
      const sign = (n: number | undefined): string => (n === undefined ? '' : ` (${n >= 0 ? '+' : ''}${n})`)
      this.logRefresh(`${stamp} total=${total ?? '-'}${sign(dTotal)} like=${likes ?? '-'}${sign(dLikes)} watching=${watching ?? '-'}`)
    } catch (e: any) {
      this.logRefresh(`${stamp} gagal: ${String(e?.message ?? e).slice(0, 80)}`)
    } finally {
      this.refreshing = false
    }
  }

  private logRefresh(line: string): void {
    this.debug.refreshLog.push(line)
    if (this.debug.refreshLog.length > 8) this.debug.refreshLog.shift()
  }

  private scheduleReconnect(): void {
    this.attempts += 1
    if (this.attempts > MAX_ATTEMPTS) {
      this.setStatus('error', 'Koneksi terputus. Klik Hubungkan untuk mencoba lagi.')
      return
    }
    const delay = Math.min(3000 * 2 ** (this.attempts - 1), 60000)
    this.setStatus('reconnecting', `Terputus. Mencoba lagi dalam ${Math.round(delay / 1000)} detik…`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.manualStop) void this.start(true)
    }, delay)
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
    this.stopRefresh()
    this.yt = null
    for (const [video, owner] of activeVideos) if (owner === this.source) activeVideos.delete(video)
    const c = this.chat
    this.chat = null
    if (c) {
      try { c.removeAllListeners?.() } catch { /* */ }
      try { c.stop?.() } catch { /* */ }
    }
  }

  private resetData(): void {
    this.chats = []
    this.stats = { viewers: 0, totalViewers: 0, likes: 0 }
    this.statsDirty = false
    this.seen = new Set()
    this.avatars.clear()
    for (const [item, owner] of shownItems) if (owner === this.source) shownItems.delete(item)
    this.debug = emptyDebug()
    this.ytTotal = undefined
    this.peak = 0
    this.lastMdViewersAt = 0
    this.viewersSource = '-'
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
    if (!this.chats.length && !this.statsDirty) return
    const batch: Batch = {
      source: this.source,
      platform: 'youtube',
      chats: this.chats,
      gifts: [],
      events: [],
      stats: this.statsDirty ? { ...this.stats } : undefined
    }
    this.chats = []
    this.statsDirty = false
    publishBatch(batch)
  }

  private setStatus(state: ConnState, message?: string): void {
    this.state = state
    publishStatus({ source: this.source, platform: 'youtube', state, message, username: this.label, title: this.title })
  }
}
