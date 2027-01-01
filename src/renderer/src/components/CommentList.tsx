import { Component, type JSX } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ChatItem, Settings } from '../../../shared/types'
import { hueOf, levelTier, NOTICE_TEXT, paidLabel, ROLE, teamTier } from '../../../web/feed.js'
import { GiftImage } from './GiftStrip'
import { Icon } from './Icon'
import { PlatformTag } from './PlatformTag'

const hide = (e: Event): void => void ((e.currentTarget as HTMLElement).style.display = 'none')

/** Emote yang gambarnya gagal dimuat diganti namanya, supaya komentar tidak tampil kosong */
function Emote({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{alt}</>
  return <img class="emoji" src={url} alt={alt} title={alt} decoding="async" referrerpolicy="no-referrer" onError={() => setFailed(true)} />
}

const keyOf = (c: ChatItem): string => `${c.source}-${c.id}`

interface RowProps {
  c: ChatItem
  hideAvatars: boolean
  showLevel: boolean
  showTeam: boolean
  sourceStyle: 'text' | 'logo'
  showSource: boolean
  pinned: boolean
  onPin: (c: ChatItem | null) => void
}

/** Gift, sticker, follow, dan share: kartu yang berbeda dari komentar */
function Notice({ c, tag }: { c: ChatItem; tag: JSX.Element | null }) {
  if (c.notice === 'follow' || c.notice === 'share') {
    return (
      <div class={`nt nt-${c.notice}`}>
        <span class="nt-icon">
          <Icon name={c.notice} />
        </span>
        {tag}
        <span class="nt-text">
          <b>{c.nick}</b> {NOTICE_TEXT[c.notice]}
        </span>
      </div>
    )
  }
  const p = c.paid
  const text = c.gift ? `mengirim ${c.gift.name}` : p?.kind === 'sticker' ? 'mengirim Super Sticker' : p?.amount || !c.text ? 'mengirim gift' : c.text
  const n = c.gift ? (c.gift.count > 1 ? `×${c.gift.count}` : '') : p?.amount
  return (
    <div class="nt nt-gift">
      {tag}
      <span class="nt-text">
        <b>{c.nick}</b> {text}
      </span>
      <GiftImage src={c.gift?.image ?? p?.image} />
      {n ? <b class="nt-n">{n}</b> : null}
    </div>
  )
}

/** Isi komentar tidak pernah berubah, jadi baris lama tidak digambar ulang saat komentar baru masuk */
class Comment extends Component<RowProps> {
  shouldComponentUpdate(next: RowProps): boolean {
    return (Object.keys(next) as (keyof RowProps)[]).some((k) => next[k] !== this.props[k])
  }

  render({ c, hideAvatars, showLevel, showTeam, sourceStyle, showSource, pinned, onPin }: RowProps) {
    const notice = c.notice || c.paid?.kind === 'gift' || c.paid?.kind === 'sticker'
    const tag = showSource ? <PlatformTag platform={c.platform} no={c.no} mode={sourceStyle} /> : null
    const kind = notice ? ' notice' : c.paid ? ` paid paid-${c.paid.kind}` : ''
    return (
      <div class={`comment item${kind}`} style={{ '--hue': hueOf(c.user || c.nick) }}>
        {hideAvatars ? null : (
          <span class="avatar" aria-hidden="true">
            {Array.from(c.nick || '?')[0].toUpperCase()}
            {c.avatar ? <img src={c.avatar} referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" onError={hide} /> : null}
          </span>
        )}
        {notice ? (
          <Notice c={c} tag={tag} />
        ) : (
          <div class="comment-body">
            <span class="comment-head">
              {tag}
              {showLevel && c.level ? (
                <span class={`lv lv-${levelTier(c.level)}`} title={`Level gift ${c.level}`}>
                  {c.level}
                </span>
              ) : null}
              {showLevel && c.role ? <span class={`role role-${c.role}`}>{ROLE[c.role]}</span> : null}
              {showTeam && c.team ? (
                <span class={`team team-${teamTier(c.team)}`} title={`Level team ${c.team}`}>
                  <i />
                  {c.team}
                </span>
              ) : null}
              <span class="comment-name">{c.nick}</span>
              {c.paid ? <span class="paid-amt">{paidLabel(c.paid)}</span> : null}
            </span>{' '}
            <span class="comment-text">
              {c.parts
                ? c.parts.map((p, i) =>
                    p.t === 'text' ? p.v : <Emote key={i} url={p.url} alt={p.alt} />
                  )
                : c.text}
            </span>
          </div>
        )}
        {notice ? null : (
          <button
            type="button"
            class={`pin-btn ${pinned ? 'on' : ''}`}
            title={pinned ? 'Lepas sematan' : 'Sematkan komentar'}
            aria-label={`${pinned ? 'Lepas sematan' : 'Sematkan'} komentar ${c.nick}`}
            onClick={() => onPin(pinned ? null : c)}
          >
            <Icon name="pin" size={16} />
          </button>
        )}
      </div>
    )
  }
}

interface Props {
  chats: ChatItem[]
  pinned: ChatItem | null
  onPin: (c: ChatItem | null) => void
  settings: Settings
  /** tampilkan penanda sumber di tiap komentar */
  showSource: boolean
  empty: string
}

export function CommentList({ chats, pinned, onPin, settings, showSource, empty }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  /** Kursor di tombol sematkan: daftar ditahan supaya tombolnya tidak bergeser saat akan diklik */
  const hold = useRef(false)
  const lastTop = useRef(0)
  const lastSeen = useRef('')
  const [away, setAway] = useState(false)

  const toBottom = (): void => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }

  useLayoutEffect(() => {
    if (stick.current && !hold.current) toBottom()
  }, [chats])

  // Gambar yang selesai dimuat, baris gift yang muncul, atau jendela yang diubah ukurannya menggeser isi daftar.
  // Tanpa ini, komentar terbaru tertutup di bawah tepi sampai komentar berikutnya masuk.
  useEffect(() => {
    const ro = new ResizeObserver(() => stick.current && !hold.current && toBottom())
    ro.observe(box.current as Element)
    ro.observe(inner.current as Element)
    return () => ro.disconnect()
  }, [])

  const onScroll = (): void => {
    const el = box.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    // Berhenti mengikuti hanya bila pengguna benar-benar menggulir ke atas, bukan karena isi bertambah tinggi
    if (atBottom) stick.current = true
    else if (!hold.current && el.scrollTop < lastTop.current - 2) stick.current = false
    lastTop.current = el.scrollTop
    if (away === stick.current) {
      const last = chats[chats.length - 1]
      lastSeen.current = last ? keyOf(last) : ''
      setAway(!stick.current)
    }
  }

  const setHold = (on: boolean): void => {
    if (hold.current === on) return
    hold.current = on
    if (!on && stick.current) toBottom()
  }

  // Bilah sematan yang muncul atau hilang menggeser daftar. Geser balik, supaya klik kedua tidak kena komentar lain.
  const topBefore = useRef<number | null>(null)
  const togglePin = useCallback((c: ChatItem | null) => {
    topBefore.current = box.current?.getBoundingClientRect().top ?? null
    onPin(c)
  }, [onPin])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || topBefore.current === null) return
    el.scrollTop += el.getBoundingClientRect().top - topBefore.current
    lastTop.current = el.scrollTop
    topBefore.current = null
  }, [pinned])

  const jump = (): void => {
    stick.current = true
    toBottom()
    setAway(false)
  }

  const seenAt = away ? chats.findIndex((c) => keyOf(c) === lastSeen.current) : 0
  const unread = away ? chats.length - 1 - seenAt : 0

  const pinnedKey = pinned ? keyOf(pinned) : ''
  const look = {
    hideAvatars: settings.hideAvatars,
    showLevel: settings.showLevel,
    showTeam: settings.showTeam,
    sourceStyle: settings.sourceStyle,
    showSource,
    onPin: togglePin
  }

  return (
    <>
      {pinned ? (
        <section class="pinned" aria-label="Komentar yang disematkan">
          <Comment key={pinnedKey} c={pinned} pinned {...look} />
        </section>
      ) : null}
      <div class="comments-wrap">
        <div
          class="comments"
          ref={box}
          onScroll={onScroll}
          onMouseOver={(e) => setHold(!!(e.target as Element).closest('.pin-btn'))}
          onMouseLeave={() => setHold(false)}
          onWheel={(e) => {
            if (e.deltaY < 0) hold.current = false
          }}
        >
          <div class={`comments-in ${settings.chatStyle}`} ref={inner}>
            {chats.length ? (
              chats.map((c) => (
                <Comment key={keyOf(c)} c={c} pinned={keyOf(c) === pinnedKey} {...look} />
              ))
            ) : (
              <p class="empty">{empty}</p>
            )}
          </div>
        </div>
        {away ? (
          <button class="jump" onClick={jump}>
            {unread > 0 ? `${unread} komentar baru` : 'Ke komentar terbaru'}
          </button>
        ) : null}
      </div>
    </>
  )
}
