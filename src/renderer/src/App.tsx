import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { ChatItem, ConnState, EventItem, GiftItem, Settings, Stats, UpdateState } from '../../shared/types'
import { isBusy } from './utils'
import { Header } from './components/Header'
import { SourceCard } from './components/SourceCard'
import { GiftStrip } from './components/GiftStrip'
import { CommentList } from './components/CommentList'
import { EventTicker, type LiveEvent } from './components/EventTicker'
import { Watermark } from './components/Watermark'
import { SettingsView, type PageId } from './settings/SettingsView'

const MAX_CHATS = 300
const MAX_GIFTS = 15
const EVENT_TTL_MS = 10_000
/** join baru tidak menimpa join sebelumnya sebelum waktu ini (hindari berkedip) */
const JOIN_MIN_MS = 1500

/** Gabungkan notifikasi (join) baru ke satu slot tampilan: yang terbaru menang, tapi tidak lebih cepat dari JOIN_MIN_MS */
function mergeEvent(prev: LiveEvent[], incoming: EventItem[], now: number): LiveEvent[] {
  let cur: LiveEvent | undefined = prev[prev.length - 1]
  for (const e of incoming) {
    if (cur && now - cur.t < JOIN_MIN_MS) continue
    cur = { id: e.id, kind: e.kind, nick: e.nick, t: now }
  }
  return cur ? [cur] : []
}
const EMPTY_STATS: Stats = { viewers: 0, totalViewers: 0, likes: 0 }

/** Status satu platform */
interface Plat {
  state: ConnState
  message?: string
  username: string
}
const IDLE: Plat = { state: 'idle', username: '' }

/** Status gabungan untuk header: yang aktif menang atas yang gagal/idle */
function aggregate(a: ConnState, b: ConnState): ConnState {
  const all = [a, b]
  for (const s of ['connected', 'reconnecting', 'connecting'] as ConnState[]) if (all.includes(s)) return s
  return all.find((s) => s !== 'idle') ?? 'idle'
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const settingsRef = useRef<Settings | null>(null)
  settingsRef.current = settings
  const [tt, setTt] = useState<Plat>(IDLE)
  const [yt, setYt] = useState<Plat>(IDLE)
  const [ttStats, setTtStats] = useState<Stats>(EMPTY_STATS)
  const [ytStats, setYtStats] = useState<Stats>(EMPTY_STATS)
  const [chats, setChats] = useState<ChatItem[]>([])
  const [gifts, setGifts] = useState<GiftItem[]>([])
  const [events, setEvents] = useState<LiveEvent[]>([])
  /** halaman Pengaturan yang terbuka; undefined = Pengaturan tertutup, null = daftar kategori */
  const [page, setPage] = useState<PageId | null | undefined>(undefined)
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const pending = useRef(0)
  const [clickThrough, setClickThrough] = useState(false)

  useEffect(() => {
    window.overlay.getSettings().then((s) => {
      setSettings(s)
      setClickThrough(s.clickThrough)
    })

    const offBatch = window.overlay.onBatch((b) => {
      if (b.stats) (b.platform === 'youtube' ? setYtStats : setTtStats)(b.stats)
      // follow dan share tampil di daftar chat bersama komentar; hanya join yang tetap di ticker bawah
      const s = settingsRef.current
      const joins: EventItem[] = []
      const notices: ChatItem[] = []
      for (const e of b.events ?? []) {
        if (e.kind === 'join') {
          if (!s || s.showJoin) joins.push(e)
        } else if (!s || (e.kind === 'follow' ? s.showFollow : s.showShare)) {
          notices.push({ id: e.id, platform: b.platform, user: e.user, nick: e.nick, avatar: e.avatar, text: '', notice: e.kind })
        }
      }
      if (!s || s.showGift) {
        for (const g of b.gifts) {
          notices.push({ id: g.id, platform: b.platform, user: g.user, nick: g.nick, avatar: g.avatar, text: '', notice: 'gift', gift: { name: g.gift, count: g.count, image: g.image } })
        }
      }
      const incoming = notices.length ? b.chats.concat(notices) : b.chats
      if (incoming.length) {
        setChats((prev) => {
          const next = prev.concat(incoming)
          return next.length > MAX_CHATS ? next.slice(next.length - MAX_CHATS) : next
        })
      }
      if (joins.length) {
        const now = Date.now()
        setEvents((prev) => mergeEvent(prev, joins, now))
      }
      if (b.gifts.length) {
        setGifts((prev) => b.gifts.slice().reverse().concat(prev).slice(0, MAX_GIFTS))
      }
    })
    const offStatus = window.overlay.onStatus((s) => {
      const set = s.platform === 'youtube' ? setYt : setTt
      set((prev) => ({ state: s.state, message: s.message, username: s.username || prev.username }))
    })
    const offCT = window.overlay.onClickThrough(setClickThrough)
    void window.overlay.getUpdate().then(setUpdate)
    const offUp = window.overlay.onUpdate(setUpdate)

    return () => {
      offBatch()
      offStatus()
      offCT()
      offUp()
    }
  }, [])

  // Notifikasi hilang sendiri setelah beberapa detik; timer hanya jalan saat ada notifikasi
  useEffect(() => {
    if (!events.length) return
    const t = setInterval(() => {
      const now = Date.now()
      setEvents((prev) => {
        const next = prev.filter((e) => now - e.t < EVENT_TTL_MS)
        return next.length === prev.length ? prev : next
      })
    }, 1000)
    return () => clearInterval(t)
  }, [events.length])

  const change = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s))
    pending.current++
    // Jawaban lama diabaikan bila masih ada perubahan yang dikirim, supaya slider tidak melompat mundur saat digeser
    void window.overlay.setSettings(patch).then((s) => {
      if (--pending.current === 0) setSettings(s)
    })
  }, [])

  const connectTiktok = useCallback((name: string) => {
    setChats((prev) => prev.filter((c) => c.platform !== 'tiktok'))
    setGifts([])
    setEvents([])
    setTtStats(EMPTY_STATS)
    setSettings((s) => (s ? { ...s, username: name } : s))
    window.overlay.connect(name)
  }, [])

  const connectYoutube = useCallback((input: string) => {
    setChats((prev) => prev.filter((c) => c.platform !== 'youtube'))
    setYtStats(EMPTY_STATS)
    setSettings((s) => (s ? { ...s, youtubeInput: input } : s))
    window.overlay.connectYoutube(input)
  }, [])

  if (!settings) return null

  const ttBusy = isBusy(tt.state)
  const ytBusy = isBusy(yt.state)
  // Penanda sumber hanya perlu saat dua platform aktif, atau saat daftar masih memuat komentar dari keduanya
  const showSource =
    (ttBusy && ytBusy) ||
    (chats.some((c) => c.platform === 'tiktok') && chats.some((c) => c.platform === 'youtube'))
  const hasUpdate = update?.status === 'available' || update?.status === 'ready'
  const full = settings.mode === 'full'

  return (
    <div class={`app ${settings.noAnimation ? 'noanim' : ''}`} data-theme={settings.theme} style={`--fs:${settings.fontSize}px`}>
      <Header
        state={aggregate(tt.state, yt.state)}
        clickThrough={clickThrough}
        settingsOpen={page !== undefined}
        updateReady={hasUpdate}
        onToggleSettings={() => setPage((p) => (p === undefined ? null : undefined))}
      />

      {page !== undefined ? (
        <SettingsView page={page} onPage={setPage} settings={settings} onChange={change} update={update} />
      ) : null}

      <div class="main" hidden={page !== undefined}>
        {hasUpdate ? (
          <button class="update-bar" onClick={() => setPage('update')}>
            Versi {update?.latest} tersedia <span>Lihat</span>
          </button>
        ) : null}
        <div class="sources">
          <SourceCard
            platform="tiktok"
            initial={settings.username}
            placeholder="Username TikTok"
            state={tt.state}
            message={tt.message}
            name={tt.username ? `@${tt.username}` : ''}
            stats={ttStats}
            showStats={full}
            onConnect={connectTiktok}
            onDisconnect={() => window.overlay.disconnect()}
          />
          <SourceCard
            platform="youtube"
            initial={settings.youtubeInput}
            placeholder="Link live atau @handle YouTube"
            state={yt.state}
            message={yt.message}
            name={yt.username}
            stats={ytStats}
            showStats={full}
            onConnect={connectYoutube}
            onDisconnect={() => window.overlay.disconnectYoutube()}
          />
        </div>
        {full ? <GiftStrip gifts={gifts} /> : null}
        <CommentList
          chats={chats}
          settings={settings}
          showSource={showSource}
          empty={ttBusy || ytBusy ? 'Menunggu komentar pertama…' : 'Isi akun yang sedang live di atas, lalu klik Hubungkan.'}
        />
        {settings.showJoin && ttBusy ? <EventTicker events={events} /> : null}
        <Watermark />
      </div>
    </div>
  )
}
