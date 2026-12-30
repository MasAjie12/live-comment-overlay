import type { ObsConfig } from './obs'

export type Platform = 'tiktok' | 'youtube'

export type ConnState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'ended'
  | 'error'

/** Komentar berbayar / khusus YouTube: Super Chat, Super Sticker, atau member baru */
export interface PaidInfo {
  kind: 'superchat' | 'sticker' | 'member' | 'gift'
  /** mis. "Rp50.000" atau "$5.00" (teks asli dari YouTube) */
  amount?: string
  /** Hanya gift dan sticker: gambar aslinya */
  image?: string
}

/** Potongan isi komentar bila ada emoji gambar (emoji kustom channel YouTube) */
export type ChatPart = { t: 'text'; v: string } | { t: 'emoji'; url: string; alt: string }

export interface ChatItem {
  id: number
  /** Sumber komentar. id hanya unik per platform, jadi kunci unik = platform + id */
  platform: Platform
  user: string
  nick: string
  text: string
  avatar?: string
  /** Level gifter (badge level gift) pengirim komentar, jika terbaca */
  level?: number
  /** Hanya YouTube: Super Chat / Super Sticker / membership */
  paid?: PaidInfo
  /** Hanya diisi bila komentar memuat emoji gambar; jika tidak ada, pakai `text` */
  parts?: ChatPart[]
  /** Hanya TikTok: baris notifikasi (bukan komentar) yang ditampilkan di daftar chat. Gift: isinya di `gift` */
  notice?: 'follow' | 'share' | 'gift'
  gift?: { name: string; count: number; image?: string }
  /** Hanya TikTok: level team (fans club, ikon hati) pengirim komentar, jika terbaca */
  team?: number
}

export type EventKind = 'join' | 'follow' | 'share'

export interface EventItem {
  id: number
  kind: EventKind
  user: string
  nick: string
  avatar?: string
}

export interface GiftItem {
  id: number
  user: string
  nick: string
  gift: string
  count: number
  diamonds: number
  avatar?: string
  /** gambar gift dari TikTok */
  image?: string
}

export interface Stats {
  viewers: number
  totalViewers: number
  likes: number
}

export interface Batch {
  platform: Platform
  stats?: Stats
  chats: ChatItem[]
  gifts: GiftItem[]
  events: EventItem[]
}

export interface StatusPayload {
  platform: Platform
  state: ConnState
  message?: string
  username?: string
}

export interface Diag {
  state: ConnState
  roomId?: string
  /** jumlah pesan WebSocket mentah yang masuk dari TikTok */
  wsMessages: number
  /** jumlah pesan terdecode per tipe (mis. WebcastChatMessage) */
  events: Record<string, number>
  lastError?: string
  /** nasib setiap komentar: diterima, ditampilkan, ganda (dibuang), kosong, dan gagal didecode library */
  chat: { received: number; shown: number; duplicate: number; empty: number; undecoded: number }
  /** berapa kali berhasil menyambung ulang */
  reconnects: number
  /** lokasi field tempat level gifter terbaca (kosong = belum pernah terbaca) */
  levelSource?: string
  /** tipe:nilai mentah payGrade.level (untuk pencocokan) */
  levelRaw?: string
  /** sceneType badge yang pernah terlihat di komentar, mis. "1,4,8" */
  sceneTypes?: string
  /** contoh nilai action/kunci pesan sosial (follow/share) yang pernah masuk */
  socialProbe?: string
  /** jumlah notifikasi yang dibuat per jenis, dan yang dilewati (duplikat / tanpa nama) */
  notif?: Record<string, number>
  /** nama field (bukan isi) dari pesan pertama tiap jenis, untuk membantu pencocokan */
  fields: Record<string, string[]>
  /** badge team (fans club): jumlah komentar yang levelnya terbaca, lokasi field, dan contoh struktur */
  team?: { withTeam: number; source?: string; samples: string[]; badgeSamples: string[] }
  /** statistik emoji pada komentar */
  emoji?: {
    /** komentar yang memuat kode [xxx] */
    withCode: number
    /** kode yang berhasil diganti emoji */
    converted: number
    /** kode yang belum dikenal -> jumlah kemunculan */
    unknown: Record<string, number>
    /** komentar dengan field emotes berisi gambar */
    withEmotes: number
    /** contoh isi mentah field emotes */
    emoteSamples: string[]
  }
}

export interface Settings {
  username: string
  /** Input terakhir untuk YouTube: link live, video ID, atau @handle */
  youtubeInput: string
  mode: 'full' | 'compact'
  theme: 'dark' | 'light'
  /** Bentuk komentar di aplikasi: bubble, atau baris ringkas */
  chatStyle: 'bubble' | 'compact'
  opacity: number
  fontSize: number
  hideAvatars: boolean
  /** Tampilkan badge level gifter di komentar */
  showLevel: boolean
  /** Tampilkan badge team (fans club, ikon hati) di komentar TikTok */
  showTeam: boolean
  /** Penanda sumber komentar: teks (TT / YT) atau logo TikTok / YouTube */
  sourceStyle: 'text' | 'logo'
  /** Aktifkan server overlay untuk OBS (Browser Source) di komputer ini */
  overlayEnabled: boolean
  /** Token acak untuk URL overlay (dibuat otomatis oleh aplikasi) */
  overlayToken?: string
  /** Tampilan overlay OBS (diatur dari Pengaturan, langsung berlaku di OBS) */
  obs: ObsConfig
  /** Aktifkan halaman pemantau untuk HP di jaringan WiFi yang sama */
  mobileEnabled: boolean
  /** Kode acak untuk alamat halaman HP (dibuat otomatis oleh aplikasi) */
  mobileToken?: string
  /** Periksa versi baru di GitHub Releases saat aplikasi dibuka */
  autoCheckUpdate: boolean
  /** Notifikasi di bawah komentar */
  showJoin: boolean
  showFollow: boolean
  showShare: boolean
  /** Tampilkan gift TikTok di daftar komentar */
  showGift: boolean
  noAnimation: boolean
  disableGpu: boolean
  clickThrough: boolean
  bounds?: { x: number; y: number; width: number; height: number }
  /** Opsional: API key Euler Stream (untuk mengurangi rate limit). Isi manual di settings.json */
  signApiKey?: string
}

/** Status server lokal (overlay OBS atau halaman HP) */
export interface ServerInfo {
  enabled: boolean
  /** Alamat lengkap. Halaman HP bisa punya beberapa alamat bila komputer terhubung ke beberapa jaringan */
  urls: string[]
  /** jumlah halaman yang sedang terhubung */
  clients: number
  error?: string
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'installing' | 'error' | 'unsupported'
  current: string
  latest?: string
  notes?: string
  publishedAt?: string
  /** ukuran installer (byte) */
  size?: number
  /** 0-100 */
  progress: number
  message?: string
}

export interface OverlayApi {
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  connect(username: string): Promise<void>
  disconnect(): Promise<void>
  /** input: link live/video, video ID, atau @handle / link channel YouTube */
  connectYoutube(input: string): Promise<void>
  disconnectYoutube(): Promise<void>
  getMemory(): Promise<number>
  getDiag(): Promise<Diag>
  /** Laporan diagnostik YouTube (teks) untuk mencari field total penonton */
  getYoutubeReport(): Promise<string>
  getOverlayInfo(): Promise<ServerInfo>
  getMobileInfo(): Promise<ServerInfo>
  /** Kirim beberapa komentar contoh ke overlay OBS */
  testOverlay(): Promise<void>
  /** Ganti kode alamat halaman HP; perangkat lama langsung terputus */
  resetMobileToken(): Promise<ServerInfo>
  copyText(text: string): Promise<void>
  getUpdate(): Promise<UpdateState>
  checkUpdate(): Promise<UpdateState>
  downloadUpdate(): Promise<UpdateState>
  installUpdate(): Promise<UpdateState>
  onUpdate(cb: (s: UpdateState) => void): () => void
  restart(): Promise<void>
  quit(): Promise<void>
  /** Buka link di browser. Hanya link yang terdaftar di shared/links.ts yang diizinkan */
  openExternal(url: string): Promise<void>
  minimize(): Promise<void>
  onBatch(cb: (b: Batch) => void): () => void
  onStatus(cb: (s: StatusPayload) => void): () => void
  onClickThrough(cb: (on: boolean) => void): () => void
}

/** Satu baris yang dikirim ke halaman overlay OBS dan halaman HP */
export interface FeedRow {
  id: string
  /** waktu baris dibuat (ms); dipakai halaman untuk menghitung "hilang otomatis" */
  t: number
  platform: Platform
  kind: 'chat' | 'follow' | 'share' | 'gift'
  nick: string
  user: string
  text: string
  avatar?: string
  parts?: ChatPart[]
  paid?: PaidInfo
  level?: number
  team?: number
  /** Hanya gift: gambar dan jumlahnya */
  image?: string
  count?: number
}
