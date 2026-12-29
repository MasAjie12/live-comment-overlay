import { useState } from 'preact/hooks'
import type { ConnState, Platform, Stats } from '../../../shared/types'
import { STATE_LABEL, fmt, isBusy } from '../utils'
import { Icon } from './Icon'
import { PLATFORM_NAME, PlatformTag } from './PlatformTag'

interface Props {
  platform: Platform
  initial: string
  placeholder: string
  state: ConnState
  message?: string
  /** nama yang ditampilkan saat terhubung (mis. @user atau nama channel) */
  name: string
  stats: Stats
  showStats: boolean
  onConnect(value: string): void
  onDisconnect(): void
}

/** Satu platform: kolom isian sebelum terhubung, lalu berubah menjadi nama + statistik */
export function SourceCard({ platform, initial, placeholder, state, message, name, stats, showStats, onConnect, onDisconnect }: Props) {
  const [value, setValue] = useState(initial)

  if (isBusy(state)) {
    return (
      <section class="source" aria-label={PLATFORM_NAME[platform]}>
        <div class="source-row">
          <PlatformTag platform={platform} />
          <span class="source-name">{name || STATE_LABEL[state]}</span>
          {state === 'connected' && showStats ? (
            <span class="stats">
              <span title="Penonton saat ini">
                <Icon name="eye" size={14} />
                {fmt(stats.viewers)}
              </span>
              <span title="Total penonton (perkiraan sejak terhubung)">
                <Icon name="users" size={14} />
                {fmt(stats.totalViewers)}
              </span>
              <span title="Like">
                <Icon name="heart" size={14} />
                {fmt(stats.likes)}
              </span>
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
      </form>
      {message ? <p class="source-msg">{message}</p> : null}
    </section>
  )
}
