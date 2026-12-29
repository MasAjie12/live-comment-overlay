import { useMemo, useState } from 'preact/hooks'
import qrcode from 'qrcode-generator'
import type { PageProps } from './SettingsView'
import { CopyButton, Group, ServerStatus, Toggle, usePoll } from './controls'

function Qr({ text }: { text: string }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    let path = ''
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
    return { path, n }
  }, [text])
  return (
    <svg class="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} shape-rendering="crispEdges" role="img" aria-label="Kode QR alamat untuk HP">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      <path d={path} fill="#111" />
    </svg>
  )
}

export function MobilePage({ settings: s, onChange }: PageProps) {
  const [info, setInfo] = usePoll(() => window.overlay.getMobileInfo(), 1500, s.mobileEnabled)
  const [pick, setPick] = useState(0)
  const urls = info?.urls ?? []
  const url = urls[pick] ?? urls[0]

  return (
    <>
      <Group note={s.mobileEnabled ? undefined : 'Komentar, gift, dan jumlah penonton bisa dibaca dari browser HP. HP dan komputer harus memakai WiFi yang sama.'}>
        <Toggle label="Aktifkan halaman HP" value={s.mobileEnabled} onChange={(mobileEnabled) => onChange({ mobileEnabled })} />
        {s.mobileEnabled && url ? (
          <div class="qr-box">
            <Qr text={url} />
            <p>Pindai dengan kamera HP, atau buka alamat ini di browser:</p>
            <p class="url">{url}</p>
            <CopyButton text={url} label="Salin alamat" />
          </div>
        ) : null}
        {s.mobileEnabled ? <ServerStatus info={info} idle="Belum ada HP yang terhubung" active={(n) => `${n} perangkat terhubung`} /> : null}
      </Group>

      {s.mobileEnabled && urls.length > 1 ? (
        <Group title="Jaringan" note="Komputer ini tersambung ke beberapa jaringan. Bila halaman tidak terbuka di HP, coba alamat lain.">
          {urls.map((u, i) => (
            <label class="set-row" key={u}>
              <span class="set-label">{new URL(u).hostname}</span>
              <input type="radio" name="net" checked={u === url} onChange={() => setPick(i)} />
            </label>
          ))}
        </Group>
      ) : null}

      {s.mobileEnabled ? (
        <>
          <Group title="Tidak bisa dibuka di HP?">
            <ul class="steps">
              <li>Pastikan HP memakai WiFi yang sama, bukan data seluler.</li>
              <li>Bila Windows menampilkan izin Firewall, pilih Izinkan untuk jaringan pribadi.</li>
              <li>WiFi tamu atau WiFi umum sering memblokir sambungan antar perangkat.</li>
            </ul>
          </Group>
          <Group title="Keamanan" note="Siapa pun di WiFi yang sama dan punya alamat ini bisa membaca komentar, tetapi tidak bisa mengendalikan aplikasi.">
            <div class="set-row">
              <span class="set-label">
                Ganti kode alamat
                <small>HP yang sedang terhubung akan terputus</small>
              </span>
              <button class="btn-soft" onClick={() => void window.overlay.resetMobileToken().then(setInfo)}>
                Ganti
              </button>
            </div>
          </Group>
        </>
      ) : null}
    </>
  )
}
