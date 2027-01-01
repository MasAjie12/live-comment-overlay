import type { JSX } from 'preact'
import type { Settings, UpdateState } from '../../../shared/types'
import { Icon, type IconName } from '../components/Icon'
import { AppearancePage, CommentsPage, ConnectionPage, PerformancePage, WindowPage } from './AppPages'
import { DockPage } from './DockPage'
import { ObsPage } from './ObsPage'
import { MobilePage } from './MobilePage'
import { AboutPage, DiagnosticsPage, UpdatePage } from './SystemPages'

export interface PageProps {
  settings: Settings
  onChange(patch: Partial<Settings>): void
  update: UpdateState | null
}

export type PageId = 'look' | 'comments' | 'window' | 'obs' | 'dock' | 'mobile' | 'connection' | 'performance' | 'update' | 'diag' | 'about'

interface Page {
  id: PageId
  icon: IconName
  title: string
  /** ringkasan keadaan saat ini di daftar kategori */
  sum(p: PageProps): string
  view(p: PageProps): JSX.Element | null
}

const GROUPS: { title: string; pages: Page[] }[] = [
  {
    title: 'Aplikasi',
    pages: [
      { id: 'look', icon: 'palette', title: 'Tampilan', sum: ({ settings: s }) => `Tema ${s.theme === 'dark' ? 'gelap' : 'terang'}, teks ${s.fontSize} px`, view: AppearancePage },
      { id: 'comments', icon: 'chat', title: 'Komentar', sum: () => 'Foto profil, badge, notifikasi', view: CommentsPage },
      { id: 'window', icon: 'window', title: 'Jendela & pintasan', sum: ({ settings: s }) => (s.clickThrough ? 'Click-through aktif' : 'Click-through, tombol cepat'), view: WindowPage }
    ]
  },
  {
    title: 'Siaran',
    pages: [
      { id: 'obs', icon: 'obs', title: 'Overlay OBS', sum: ({ settings: s }) => (s.overlayEnabled ? 'Aktif' : 'Tampilkan komentar ke penonton'), view: ObsPage },
      { id: 'dock', icon: 'window', title: 'Dock OBS', sum: ({ settings: s }) => (s.dockEnabled ? 'Aktif' : 'Baca dan sematkan komentar di jendela OBS'), view: DockPage },
      { id: 'mobile', icon: 'phone', title: 'Pantau lewat HP', sum: ({ settings: s }) => (s.mobileEnabled ? 'Aktif' : 'Baca komentar dari HP'), view: MobilePage }
    ]
  },
  {
    title: 'Sistem',
    pages: [
      { id: 'connection', icon: 'link', title: 'Koneksi', sum: ({ settings: s }) => (s.signApiKey ? 'API key terisi' : 'API key TikTok (opsional)'), view: ConnectionPage },
      { id: 'performance', icon: 'speed', title: 'Performa', sum: () => 'Animasi, GPU, memori', view: PerformancePage },
      {
        id: 'update',
        icon: 'update',
        title: 'Pembaruan',
        sum: ({ update: u }) => (u?.status === 'available' || u?.status === 'ready' ? `Versi ${u.latest} tersedia` : `Versi ${u?.current ?? ''}`),
        view: UpdatePage
      },
      { id: 'diag', icon: 'pulse', title: 'Diagnostik', sum: () => 'Periksa masalah komentar', view: DiagnosticsPage },
      { id: 'about', icon: 'heart', title: 'Tentang & dukungan', sum: () => 'Donasi, komunitas', view: AboutPage }
    ]
  }
]

interface Props extends PageProps {
  page: PageId | null
  onPage(p: PageId | null): void
}

export function SettingsView({ page, onPage, ...props }: Props) {
  const open = GROUPS.flatMap((g) => g.pages).find((p) => p.id === page)

  if (open) {
    const View = open.view
    return (
      <div class="settings" key={open.id}>
        <button class="settings-back" onClick={() => onPage(null)}>
          <Icon name="back" />
          <span>Pengaturan</span>
        </button>
        <h2>{open.title}</h2>
        <View {...props} />
      </div>
    )
  }

  return (
    <nav class="settings" aria-label="Kategori pengaturan">
      <h2>Pengaturan</h2>
      {GROUPS.map((g) => (
        <section class="group" key={g.title}>
          <h3>{g.title}</h3>
          <div class="group-box">
            {g.pages.map((p) => (
              <button class="nav-row" key={p.id} onClick={() => onPage(p.id)}>
                <Icon name={p.icon} size={20} />
                <span class="nav-text">
                  {p.title}
                  <small>{p.sum(props)}</small>
                </span>
                <Icon name="next" size={16} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </nav>
  )
}
