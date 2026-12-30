import type { Platform } from '../../../shared/types'
import { PLATFORM_NAME } from '../../../shared/sources'
import { PLATFORM, TIKTOK_PATH } from '../../../web/feed.js'

/** Penanda kecil sumber: teks (mis. "TT") atau logo, sesuai pengaturan */
export function PlatformTag({ platform, no, mode = 'logo' }: { platform: Platform; no?: number; mode?: 'text' | 'logo' }) {
  if (no) {
    return (
      <span class="src-pair">
        <PlatformTag platform={platform} mode={mode} />
        <b class="src-no">{no}</b>
      </span>
    )
  }
  if (mode === 'text') {
    return (
      <span class={`src src-${platform}`} title={PLATFORM_NAME[platform]}>
        {PLATFORM[platform].short}
      </span>
    )
  }
  const logo = PLATFORM[platform].logo
  return (
    <span class="src src-logo" title={PLATFORM_NAME[platform]} role="img" aria-label={PLATFORM_NAME[platform]}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {logo ? (
          <path fill={logo[1]} fill-rule="evenodd" d={logo[0]} />
        ) : (
          <g>
            <path transform="translate(-0.8 -0.6)" fill="#25f4ee" d={TIKTOK_PATH} />
            <path transform="translate(0.8 0.6)" fill="#fe2c55" d={TIKTOK_PATH} />
            <path class="logo-ink" d={TIKTOK_PATH} />
          </g>
        )}
      </svg>
    </span>
  )
}
