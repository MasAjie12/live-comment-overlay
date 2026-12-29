import type { ConnState } from '../../../shared/types'
import { STATE_LABEL } from '../utils'
import { Icon } from './Icon'

interface Props {
  /** status gabungan semua platform */
  state: ConnState
  clickThrough: boolean
  settingsOpen: boolean
  updateReady: boolean
  onToggleSettings(): void
}

export function Header({ state, clickThrough, settingsOpen, updateReady, onToggleSettings }: Props) {
  return (
    <header class="header">
      <span class={`live-pill st-${state}`}>
        <i aria-hidden="true" />
        {STATE_LABEL[state]}
      </span>
      {clickThrough ? <span class="badge">Click-through aktif</span> : null}
      <span class="spacer" />
      <button class={`btn-icon ${settingsOpen ? 'on' : ''}`} title="Pengaturan" aria-label="Pengaturan" aria-expanded={settingsOpen} onClick={onToggleSettings}>
        <Icon name="settings" />
        {updateReady ? <span class="dot-new" aria-label="Pembaruan tersedia" /> : null}
      </button>
      <button class="btn-icon" title="Kecilkan" aria-label="Kecilkan" onClick={() => window.overlay.minimize()}>
        <Icon name="minimize" />
      </button>
      <button class="btn-icon close" title="Keluar" aria-label="Keluar aplikasi" onClick={() => window.overlay.quit()}>
        <Icon name="close" />
      </button>
    </header>
  )
}
