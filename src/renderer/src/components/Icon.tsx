import { ICONS } from '../../../web/feed.js'

// Ikon garis 24x24 buatan sendiri, satu gaya di seluruh aplikasi
const PATHS = {
  ...ICONS,
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  minimize: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  palette: 'M4 5h16v11H4zM9 20h6M12 16v4',
  chat: 'M4 5h16v11H11l-4 4v-4H4z',
  obs: 'M3 6h12v12H3zM15 11l6-3.5v9L15 13',
  phone: 'M7 3h10v18H7zM11 18h2',
  link: 'M9 15l6-6M8 11l-2.5 2.5a3.5 3.5 0 0 0 5 5L13 16M11 8l2.5-2.5a3.5 3.5 0 0 1 5 5L16 13',
  speed: 'M4 17a8 8 0 1 1 16 0M12 17l4-5',
  window: 'M4 5h16v14H4zM4 9h16',
  update: 'M12 4v11M7.5 11l4.5 4.5L16.5 11M5 20h14',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  heart: 'M12 20C6.5 15.8 4 12.8 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2c0 3.6-2.5 6.6-8 10.8z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c2.2.8 3.5 2.8 3.5 5.5'
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
