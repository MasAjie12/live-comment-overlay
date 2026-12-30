import { useState } from 'preact/hooks'
import type { ConnState, Platform, Stats } from '../../../shared/types'
import { PLATFORM_NAME, isBusy } from '../../../shared/sources'
import { STATE_LABEL, fmt } from '../utils'
import { Icon } from './Icon'
import { PlatformTag } from './PlatformTag'

interface Props {
  platform: Platform
  /** nomor live bila ada beberapa di platform yang sama */
  no?: number
  initial: string
  placeholder: string
  state: ConnState
  message?: string
  /** nama yang ditampilkan saat terhubung (mis. @user atau nama channel) */
  name: string
  /** judul live YouTube */
  title?: string
  stats: Stats
  showStats: boolean
  onConnect(value: string): void
  onDisconnect(): void
  /** tidak ada bila ini satu-satunya baris */
  onRemove?(): void
}

/** Satu live: kolom isian sebelum terhubung, lalu berubah menjadi nama + statistik */
export function SourceCard({ platform, no, initial, placeholder, state, message, name, title, stats, showStats, onConnect, onDisconnect, onRemove }: Props) {
  const [value, setValue] = useState(initial)

  if (isBusy(state)) {
    return (
      <section class="source" aria-label={PLATFORM_NAME[platform]}>
        <div class="source-row">
          <PlatformTag platform={platform} no={no} />
          <span class="source-name" title={title || name}>
            {name || STATE_LABEL[state]}
            {no && title ? <small>{title}</small> : null}
          </span>
          {state === 'connected' && showStats && platform !== 'twitch' && !(platform === 'kick' && !stats.viewers) ? (
            <span class="stats">
              <span title="Penonton saat ini">
                <Icon name="eye" size={14} />
                {fmt(stats.viewers)}
              </span>
              {platform === 'kick' ? null : (
                <>
                  <span title="Total penonton (perkiraan sejak terhubung)">
                    <Icon name="users" size={14} />
                    {fmt(stats.totalViewers)}
                  </span>
                  <span title="Like">
                    <Icon name="heart" size={14} />
                    {fmt(stats.likes)}
                  </span>
                </>
              )}
            </span>
          ) : null}
          <button class="btn-quiet" onClick={onDisconnect}>
            {state === 'connected' ? 'Putuskan' : 'Batal'}
          </button>
        </div>
        {message ? <p class="source-msg wait">{message}</p> : null}
      </section>
    )
  }

  return (
    <section class="source" aria-label={PLATFORM_NAME[platform]}>
      <form
        class="source-row"
        onSubmit={(e) => {
          e.preventDefault()
          onConnect(value)
        }}
      >
        <PlatformTag platform={platform} />
        <input
          class="source-input"
          type="text"
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          spellcheck={false}
          onInput={(e) => setValue(e.currentTarget.value)}
        />
        <button class="btn-primary" type="submit" disabled={!value.trim()}>
          Hubungkan
        </button>
        {onRemove ? (
          <button class="btn-remove" type="button" title="Hapus baris ini" aria-label={`Hapus ${PLATFORM_NAME[platform]} ${initial}`} onClick={onRemove}>
            <Icon name="close" size={14} />
          </button>
        ) : null}
      </form>
      {message ? <p class="source-msg">{message}</p> : null}
    </section>
  )
}
