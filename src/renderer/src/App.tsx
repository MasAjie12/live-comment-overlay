import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { ChatItem, ConnState, EventItem, GiftItem, Platform, Settings, Stats, UpdateState } from '../../shared/types'
import { MAX_SOURCES, PLATFORMS, PLATFORM_NAME, isBusy, sourceNo } from '../../shared/sources'
import { Header } from './components/Header'
import { SourceCard } from './components/SourceCard'
import { PlatformTag } from './components/PlatformTag'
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

/** Keadaan satu live */
interface Live {
  state: ConnState
  message?: string
  username: string
  title?: string
  stats: Stats
}
const IDLE: Live = { state: 'idle', username: '', stats: EMPTY_STATS }
const PLACEHOLDER: Record<Platform, string> = { tiktok: 'Username TikTok', youtube: 'Link live atau @handle YouTube', twitch: 'Nama channel Twitch', kick: 'Nama channel Kick' }

/** Status gabungan untuk header: yang aktif menang atas yang gagal/idle */
function aggregate(all: ConnState[]): ConnState {
  for (const s of ['connected', 'reconnecting', 'connecting'] as ConnState[]) if (all.includes(s)) return s
  return all.find((s) => s !== 'idle') ?? 'idle'
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const settingsRef = useRef<Settings | null>(null)
  settingsRef.current = settings
  /** keadaan setiap live, per Source.id */
  const [lives, setLives] = useState<Record<string, Live>>({})
  const patchLive = useCallback((id: string, patch: Partial<Live>) => {
    setLives((all) => ({ ...all, [id]: { ...(all[id] ?? IDLE), ...patch } }))
  }, [])
  const [chats, setChats] = useState<ChatItem[]>([])
  const [pinned, setPinned] = useState<ChatItem | null>(null)
  const [gifts, setGifts] = useState<(GiftItem & { source: string })[]>([])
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
      if (b.stats) patchLive(b.source, { stats: b.stats })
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
      const incoming = b.chats.concat(notices)
      for (const c of incoming) {
        c.source = b.source
        c.no = b.no
      }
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
        const fresh = b.gifts.map((g) => ({ ...g, source: b.source })).reverse()
        setGifts((prev) => fresh.concat(prev).slice(0, MAX_GIFTS))
      }
    })
    const offStatus = window.overlay.onStatus((s) => {
      patchLive(s.source, { state: s.state, message: s.message, title: s.title, ...(s.username ? { username: s.username } : null) })
    })
    const offPin = window.overlay.onUnpin(() => setPinned(null))
    const offCT = window.overlay.onClickThrough(setClickThrough)
    void window.overlay.getUpdate().then(setUpdate)
    const offUp = window.overlay.onUpdate(setUpdate)

    return () => {
      offBatch()
      offStatus()
      offPin()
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

  const pin = useCallback((c: ChatItem | null) => {
    setPinned(c)
    void window.overlay.pinComment(c)
  }, [])

  const connect = useCallback((id: string, input: string) => {
    setChats((prev) => prev.filter((c) => c.source !== id))
    setGifts((prev) => prev.filter((g) => g.source !== id))
    setEvents([])
    patchLive(id, { stats: EMPTY_STATS, username: '', title: undefined })
    setSettings((s) => (s ? { ...s, sources: s.sources.map((x) => (x.id === id ? { ...x, input } : x)) } : s))
    void window.overlay.connect(id, input)
  }, [])
  const editSources = (next: Promise<Settings>): void =>
    void next.then(({ sources }) => setSettings((s) => (s ? { ...s, sources } : s)))

  if (!settings) return null

  const { sources } = settings
  const stateOf = (id: string): ConnState => lives[id]?.state ?? 'idle'
  const active = sources.filter((s) => isBusy(stateOf(s.id)))
  // Penanda sumber hanya perlu saat beberapa live aktif, atau saat daftar masih memuat komentar dari beberapa live
  const showSource = active.length > 1 || chats.some((c) => c.source !== chats[0].source)
  const hasUpdate = update?.status === 'available' || update?.status === 'ready'
  const full = settings.mode === 'full'

  return (
    <div class={`app ${settings.noAnimation ? 'noanim' : ''}`} data-theme={settings.theme} style={`--fs:${settings.fontSize}px`}>
      <Header
        state={aggregate(sources.map((s) => stateOf(s.id)))}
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
          {sources.map((s) => {
            const live = lives[s.id] ?? IDLE
            return (
              <SourceCard
                key={s.id}
                platform={s.platform}
                no={sourceNo(sources, stateOf, s.id)}
                initial={s.input}
                placeholder={PLACEHOLDER[s.platform]}
                state={live.state}
                message={live.message}
                name={live.username && s.platform === 'tiktok' ? `@${live.username}` : live.username}
                title={live.title}
                stats={live.stats}
                showStats={full}
                onConnect={(input) => connect(s.id, input)}
                onDisconnect={() => window.overlay.disconnect(s.id)}
                onRemove={sources.length > 1 ? () => editSources(window.overlay.removeSource(s.id)) : undefined}
              />
            )
          })}
          {sources.length < MAX_SOURCES ? (
            <div class="source-add">
              Tambah live
              {PLATFORMS.map((p) => (
                <button class="btn-quiet" key={p} aria-label={`Tambah live ${PLATFORM_NAME[p]}`} onClick={() => editSources(window.overlay.addSource(p))}>
                  <PlatformTag platform={p} />
                  {PLATFORM_NAME[p]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {full ? <GiftStrip gifts={gifts} /> : null}
        <CommentList
          chats={chats}
          pinned={pinned}
          onPin={pin}
          settings={settings}
          showSource={showSource}
          empty={active.length ? 'Menunggu komentar pertama…' : 'Isi akun yang sedang live di atas, lalu klik Hubungkan.'}
        />
        {settings.showJoin && active.some((s) => s.platform === 'tiktok') ? <EventTicker events={events} /> : null}
        <Watermark />
      </div>
    </div>
  )
}
