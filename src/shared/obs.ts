/** Pengaturan tampilan overlay OBS: pilihan yang tersedia, nilai bawaan, dan pembersihan nilai dari luar */

export const BUBBLES = ['none', 'dark', 'light', 'glass', 'gradient', 'outline', 'neon'] as const
export const ANIMS = ['none', 'fade', 'slide', 'rise', 'pop', 'bounce', 'flip'] as const
export type Bubble = (typeof BUBBLES)[number]
export type Anim = (typeof ANIMS)[number]

export interface ObsConfig {
  bubble: Bubble
  /** warna aksen untuk bubble gradient, garis tepi, dan neon (#rrggbb) */
  accent: string
  /** kepekatan latar bubble, 20-100 (%) */
  opacity: number
  /** kelengkungan sudut bubble (px) */
  radius: number
  /** panjang maksimal bubble, 30-100 (% lebar Browser Source) */
  maxWidth: number
  /** batas baris teks per komentar, 0 = tidak dibatasi */
  clamp: number
  anim: Anim
  /** durasi animasi (ms) */
  animMs: number
  /** ukuran huruf (px) */
  size: number
  /** jarak antar komentar (px) */
  gap: number
  /** jumlah komentar maksimum */
  lines: number
  /** komentar hilang setelah N detik, 0 = tidak hilang */
  fade: number
  align: 'bottom' | 'top'
  side: 'left' | 'right'
  /** nama di atas komentar, atau sebaris */
  layout: 'stacked' | 'inline'
  avatar: boolean
  badges: boolean
  tag: 'auto' | 'on' | 'off'
  tagStyle: 'text' | 'logo'
  gift: boolean
  follow: boolean
  share: boolean
  /** tampilkan komentar yang disematkan */
  pin: boolean
}

export const OBS_DEFAULTS: ObsConfig = {
  bubble: 'dark',
  accent: '#4f9cff',
  opacity: 80,
  radius: 16,
  maxWidth: 85,
  clamp: 0,
  anim: 'pop',
  animMs: 350,
  size: 22,
  gap: 8,
  lines: 8,
  fade: 0,
  align: 'bottom',
  side: 'left',
  layout: 'stacked',
  avatar: true,
  badges: true,
  tag: 'auto',
  tagStyle: 'logo',
  gift: true,
  follow: true,
  share: true,
  pin: true
}

/** Gambar gift Rose dari server TikTok, dipakai pada contoh dan pratinjau */
export const SAMPLE_GIFT_IMAGE = 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.png'

const RANGES: Partial<Record<keyof ObsConfig, [number, number]>> = {
  opacity: [20, 100],
  radius: [0, 40],
  maxWidth: [30, 100],
  clamp: [0, 10],
  animMs: [100, 1500],
  size: [8, 120],
  gap: [0, 40],
  lines: [1, 50],
  fade: [0, 3600]
}

const CHOICES: Partial<Record<keyof ObsConfig, readonly string[]>> = {
  bubble: BUBBLES,
  anim: ANIMS,
  align: ['bottom', 'top'],
  side: ['left', 'right'],
  layout: ['stacked', 'inline'],
  tag: ['auto', 'on', 'off'],
  tagStyle: ['text', 'logo']
}

/** Gabungkan `patch` ke `cur`; nilai yang tidak dikenal atau di luar batas diabaikan / dijepit */
export function cleanObs(patch: unknown, cur: ObsConfig = OBS_DEFAULTS): ObsConfig {
  const next: Record<string, unknown> = { ...cur }
  const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>
  for (const key of Object.keys(OBS_DEFAULTS) as (keyof ObsConfig)[]) {
    const v = p[key]
    const range = RANGES[key]
    const choice = CHOICES[key]
    if (range) {
      if (typeof v === 'number' && Number.isFinite(v)) next[key] = Math.min(range[1], Math.max(range[0], v))
    } else if (choice) {
      if (typeof v === 'string' && choice.includes(v)) next[key] = v
    } else if (key === 'accent') {
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) next[key] = v
    } else if (typeof v === 'boolean') next[key] = v
  }
  return next as unknown as ObsConfig
}
