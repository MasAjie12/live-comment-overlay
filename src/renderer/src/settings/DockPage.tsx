import type { PageProps } from './SettingsView'
import { CopyButton, Group, ServerStatus, Toggle, usePoll } from './controls'

export function DockPage({ settings: s, onChange }: PageProps) {
  const [info] = usePoll(() => window.overlay.getDockInfo(), 1500, s.dockEnabled)
  const url = info?.urls[0]

  return (
    <>
      <Group note={s.dockEnabled ? undefined : 'Baca dan sematkan komentar langsung dari jendela OBS. Dock hanya terlihat oleh kamu, tidak tampil di siaran.'}>
        <Toggle label="Aktifkan dock" value={s.dockEnabled} onChange={(dockEnabled) => onChange({ dockEnabled })} />
        {s.dockEnabled && url ? (
          <div class="set-row col">
            <ol class="steps">
              <li>Di OBS, buka menu Docks, lalu Custom Browser Docks.</li>
              <li>Isi nama bebas, misalnya Live Chat.</li>
              <li>Tempel alamat ini di kolom URL, lalu klik Apply.</li>
              <li>Seret jendela yang muncul ke sisi OBS yang kamu mau.</li>
            </ol>
            <div class="btn-row">
              <CopyButton text={url} label="Salin alamat dock" primary />
            </div>
          </div>
        ) : null}
        {s.dockEnabled ? <ServerStatus info={info} idle="Belum ada dock yang terhubung" active={() => 'Dock terhubung'} /> : null}
      </Group>

      {s.dockEnabled ? (
        <Group title="Cara pakai">
          <ul class="steps">
            <li>Sorot komentar di dock, lalu klik ikon pin untuk menyematkan. Klik lagi untuk melepas.</li>
            <li>Buka aplikasi ini sebelum OBS. Aplikasi boleh di-minimize, tetapi jangan ditutup.</li>
            <li>Jangan perlihatkan alamat dock di siaran.</li>
          </ul>
        </Group>
      ) : null}
    </>
  )
}
