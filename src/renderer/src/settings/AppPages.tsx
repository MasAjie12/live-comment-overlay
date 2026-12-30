import { useState } from 'preact/hooks'
import { LINKS } from '../../../shared/links'
import type { PageProps } from './SettingsView'
import { Group, Segment, Slider, Toggle, usePoll } from './controls'

export function AppearancePage({ settings: s, onChange }: PageProps) {
  return (
    <>
      <Group title="Tema">
        <Segment label="Warna" value={s.theme} options={[['dark', 'Gelap'], ['light', 'Terang']]} onChange={(theme) => onChange({ theme })} />
        <Slider label="Kepekatan jendela" value={Math.round(s.opacity * 100)} min={30} max={100} step={5} show={(v) => `${v}%`} onChange={(v) => onChange({ opacity: v / 100 })} />
      </Group>
      <Group title="Tata letak">
        <Slider label="Ukuran teks" value={s.fontSize} min={11} max={20} show={(v) => `${v} px`} onChange={(fontSize) => onChange({ fontSize })} />
        <Segment label="Bentuk komentar" value={s.chatStyle} options={[['bubble', 'Bubble'], ['compact', 'Ringkas']]} onChange={(chatStyle) => onChange({ chatStyle })} />
        <Segment label="Isi jendela" value={s.mode} options={[['full', 'Lengkap'], ['compact', 'Komentar saja']]} onChange={(mode) => onChange({ mode })} />
      </Group>
    </>
  )
}

export function CommentsPage({ settings: s, onChange }: PageProps) {
  return (
    <>
      <Group title="Di setiap komentar">
        <Toggle label="Foto profil" value={!s.hideAvatars} onChange={(v) => onChange({ hideAvatars: !v })} />
        <Toggle label="Level gift dan peran" desc="Peran: Host, Mod, VIP, Sub di Twitch dan Kick" value={s.showLevel} onChange={(showLevel) => onChange({ showLevel })} />
        <Toggle label="Badge team (love orange)" desc="Hanya komentar TikTok" value={s.showTeam} onChange={(showTeam) => onChange({ showTeam })} />
        <Segment label="Penanda platform" value={s.sourceStyle} options={[['logo', 'Logo'], ['text', 'Singkatan']]} onChange={(sourceStyle) => onChange({ sourceStyle })} />
      </Group>
      <Group title="Notifikasi TikTok" note="Penanda platform muncul saat beberapa live tersambung bersamaan. Pengaturan ini tidak mengubah overlay OBS.">
        <Toggle label="Follow" desc="Di daftar komentar" value={s.showFollow} onChange={(showFollow) => onChange({ showFollow })} />
        <Toggle label="Share" desc="Di daftar komentar" value={s.showShare} onChange={(showShare) => onChange({ showShare })} />
        <Toggle label="Gift" desc="Di daftar komentar" value={s.showGift} onChange={(showGift) => onChange({ showGift })} />
        <Toggle label="Penonton bergabung" desc="Di baris paling bawah" value={s.showJoin} onChange={(showJoin) => onChange({ showJoin })} />
      </Group>
    </>
  )
}

export function WindowPage({ settings: s, onChange }: PageProps) {
  return (
    <>
      <Group title="Click-through" note="Saat aktif, jendela ini tidak bisa diklik. Matikan dengan Ctrl+Shift+C atau lewat ikon di dekat jam.">
        <Toggle label="Klik menembus jendela" desc="Agar tidak mengganggu game" value={s.clickThrough} onChange={(clickThrough) => onChange({ clickThrough })} />
      </Group>
      <Group title="Tombol cepat">
        <div class="set-row">
          <span class="set-label">Tampilkan atau sembunyikan</span>
          <kbd>Ctrl+Shift+O</kbd>
        </div>
        <div class="set-row">
          <span class="set-label">Click-through</span>
          <kbd>Ctrl+Shift+C</kbd>
        </div>
      </Group>
    </>
  )
}

export function ConnectionPage({ settings: s, onChange }: PageProps) {
  return (
    <Group
      title="TikTok"
      note={
        <>
          Tidak wajib. Isi bila TikTok sering gagal tersambung karena terlalu banyak permintaan. Berlaku saat menghubungkan berikutnya.{' '}
          <button class="link" onClick={() => void window.overlay.openExternal(LINKS.euler)}>
            Buat API key di eulerstream.com
          </button>
        </>
      }
    >
      <label class="set-row col">
        <span class="set-label">API key Euler Stream</span>
        <input class="field" type="password" value={s.signApiKey ?? ''} placeholder="Kosongkan jika tidak punya" spellcheck={false} onChange={(e) => onChange({ signApiKey: e.currentTarget.value })} />
      </label>
    </Group>
  )
}

export function PerformancePage({ settings: s, onChange }: PageProps) {
  const [mem] = usePoll(() => window.overlay.getMemory(), 3000)
  const [gpuAtOpen] = useState(s.disableGpu)
  const saving = s.noAnimation && s.hideAvatars && s.obs.anim === 'none' && !s.obs.avatar

  return (
    <>
      <Group title="Mode hemat" note="Mematikan animasi dan foto profil di aplikasi dan di overlay OBS sekaligus.">
        <Toggle
          label="Hemat memori"
          desc="Untuk komputer dengan spesifikasi rendah"
          value={saving}
          onChange={(on) => onChange({ noAnimation: on, hideAvatars: on, obs: { ...s.obs, anim: on ? 'none' : 'pop', avatar: !on } })}
        />
      </Group>
      <Group title="Atur satu per satu">
        <Toggle label="Animasi di aplikasi" value={!s.noAnimation} onChange={(v) => onChange({ noAnimation: !v })} />
        <Toggle label="Animasi di overlay OBS" value={s.obs.anim !== 'none'} onChange={(v) => onChange({ obs: { ...s.obs, anim: v ? 'pop' : 'none' } })} />
        <Toggle label="Akselerasi GPU" desc="Matikan bila tampilan berkedip atau GPU lemah" value={!s.disableGpu} onChange={(v) => onChange({ disableGpu: !v })} />
        {s.disableGpu !== gpuAtOpen ? (
          <div class="set-row">
            <span class="set-label">Berlaku setelah aplikasi dibuka ulang</span>
            <button class="btn-primary" onClick={() => window.overlay.restart()}>
              Buka ulang
            </button>
          </div>
        ) : null}
      </Group>
      <Group>
        <div class="set-row">
          <span class="set-label">Memori terpakai</span>
          <span class="value">{mem === null ? '…' : `${mem} MB`}</span>
        </div>
      </Group>
    </>
  )
}
