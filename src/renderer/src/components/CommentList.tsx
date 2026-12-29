import { Component } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ChatItem, Settings } from '../../../shared/types'
import { hueOf, levelTier, paidLabel, teamTier } from '../../../web/feed.js'
import { PlatformTag } from './PlatformTag'

const NOTICE_LABEL = { follow: 'mulai mengikuti', share: 'membagikan live' } as const
const hide = (e: Event): void => void ((e.currentTarget as HTMLElement).style.display = 'none')

interface RowProps {
  c: ChatItem
  hideAvatars: boolean
  showLevel: boolean
  showTeam: boolean
  sourceStyle: 'text' | 'logo'
  showSource: boolean
}

/** Isi komentar tidak pernah berubah, jadi baris lama tidak digambar ulang saat komentar baru masuk */
class Comment extends Component<RowProps> {
  shouldComponentUpdate(next: RowProps): boolean {
    return (Object.keys(next) as (keyof RowProps)[]).some((k) => next[k] !== this.props[k])
  }

  render({ c, hideAvatars, showLevel, showTeam, sourceStyle, showSource }: RowProps) {
    const kind = c.notice ? ` notice notice-${c.notice}` : c.paid ? ` paid paid-${c.paid.kind}` : ''
    return (
      <div class={`comment item${kind}`} style={{ '--hue': hueOf(c.user || c.nick) }}>
        {hideAvatars || c.notice ? null : (
          <span class="avatar" aria-hidden="true">
            {Array.from(c.nick || '?')[0].toUpperCase()}
            {c.avatar ? <img src={c.avatar} referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" onError={hide} /> : null}
          </span>
        )}
        <div class="comment-body">
          <span class="comment-head">
            {showSource ? <PlatformTag platform={c.platform} mode={sourceStyle} /> : null}
            {showLevel && c.level ? (
              <span class={`lv lv-${levelTier(c.level)}`} title={`Level gift ${c.level}`}>
                {c.level}
              </span>
            ) : null}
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
            {c.notice
              ? NOTICE_LABEL[c.notice]
              : c.parts
                ? c.parts.map((p, i) =>
                    p.t === 'text' ? p.v : <img key={i} class="emoji" src={p.url} alt={p.alt} title={p.alt} decoding="async" referrerpolicy="no-referrer" onError={hide} />
                  )
                : c.text}
          </span>
        </div>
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
      lastSeen.current = last ? `${last.platform}-${last.id}` : ''
      setAway(!stick.current)
    }
  }

  const jump = (): void => {
    stick.current = true
    toBottom()
    setAway(false)
  }

  const seenAt = away ? chats.findIndex((c) => `${c.platform}-${c.id}` === lastSeen.current) : 0
  const unread = away ? chats.length - 1 - seenAt : 0

  return (
    <div class="comments-wrap">
      <div class="comments" ref={box} onScroll={onScroll}>
        <div class={`comments-in ${settings.chatStyle}`} ref={inner}>
          {chats.length ? (
            chats.map((c) => (
              <Comment
                key={`${c.platform}-${c.id}`}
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
