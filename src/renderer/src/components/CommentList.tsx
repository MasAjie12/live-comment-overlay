import { Component, type JSX } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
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

  render({ c, hideAvatars, showLevel, showTeam, sourceStyle, showSource }: RowProps) {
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
      </div>
    )
  }
}

interface Props {
  chats: ChatItem[]
  settings: Settings
  /** tampilkan penanda sumber di tiap komentar */
  showSource: boolean
  empty: string
}

export function CommentList({ chats, settings, showSource, empty }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const lastTop = useRef(0)
  const lastSeen = useRef('')
  const [away, setAway] = useState(false)

  const toBottom = (): void => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }

  useLayoutEffect(() => {
    if (stick.current) toBottom()
  }, [chats])

  // Gambar yang selesai dimuat, baris gift yang muncul, atau jendela yang diubah ukurannya menggeser isi daftar.
  // Tanpa ini, komentar terbaru tertutup di bawah tepi sampai komentar berikutnya masuk.
  useEffect(() => {
    const ro = new ResizeObserver(() => stick.current && toBottom())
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
    else if (el.scrollTop < lastTop.current - 2) stick.current = false
    lastTop.current = el.scrollTop
    if (away === stick.current) {
      const last = chats[chats.length - 1]
      lastSeen.current = last ? keyOf(last) : ''
      setAway(!stick.current)
    }
  }

  const jump = (): void => {
    stick.current = true
    toBottom()
    setAway(false)
  }

  const seenAt = away ? chats.findIndex((c) => keyOf(c) === lastSeen.current) : 0
  const unread = away ? chats.length - 1 - seenAt : 0

  return (
    <div class="comments-wrap">
      <div class="comments" ref={box} onScroll={onScroll}>
        <div class={`comments-in ${settings.chatStyle}`} ref={inner}>
          {chats.length ? (
            chats.map((c) => (
              <Comment
                key={keyOf(c)}
                c={c}
                hideAvatars={settings.hideAvatars}
                showLevel={settings.showLevel}
                showTeam={settings.showTeam}
                sourceStyle={settings.sourceStyle}
                showSource={showSource}
              />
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
  )
}
