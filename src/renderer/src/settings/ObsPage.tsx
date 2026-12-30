import { useEffect, useRef } from 'preact/hooks'
import type { FeedRow } from '../../../shared/types'
import { SAMPLE_GIFT_IMAGE, type Anim, type Bubble, type ObsConfig } from '../../../shared/obs'
import { createFeed, type Feed } from '../../../web/feed.js'
import type { PageProps } from './SettingsView'
import { CopyButton, Group, Segment, ServerStatus, Slider, Toggle, usePoll } from './controls'

const BUBBLE_LABEL: [Bubble, string][] = [
  ['dark', 'Gelap'],
  ['light', 'Terang'],
  ['glass', 'Kaca'],
  ['gradient', 'Gradasi'],
  ['outline', 'Garis tepi'],
  ['neon', 'Neon'],
  ['none', 'Tanpa bubble']
]
const ANIM_LABEL: [Anim, string][] = [
  ['pop', 'Pop up'],
  ['bounce', 'Memantul'],
  ['slide', 'Geser'],
  ['rise', 'Naik'],
  ['flip', 'Balik'],
  ['fade', 'Memudar'],
  ['none', 'Mati']
]
const ACCENTS = ['#4f9cff', '#ff5a6a', '#ff8b2b', '#35c98a', '#b06cff', '#ffd23f']

const SAMPLES: Omit<FeedRow, 'id' | 't'>[] = [
  { platform: 'tiktok', kind: 'chat', nick: 'Rani', user: 'a1', text: 'Halo kak, semangat live-nya!', level: 12, team: 8 },
  { platform: 'tiktok', kind: 'gift', nick: 'Bagas', user: 'b7', text: 'mengirim Rose', count: 5, image: SAMPLE_GIFT_IMAGE },
  { platform: 'tiktok', kind: 'chat', nick: 'Dewi Lestari', user: 'c4', text: 'Ini komentar yang cukup panjang, supaya batas lebar bubble dan jumlah barisnya kelihatan', level: 27 },
  { platform: 'tiktok', kind: 'follow', nick: 'Yoga', user: 'd2', text: '' },
  { platform: 'tiktok', kind: 'share', nick: 'Nadia', user: 'e5', text: '' }
]

/** Memakai kode yang sama dengan halaman OBS, jadi hasilnya sama persis dengan yang tampil di siaran */
function Preview({ cfg }: { cfg: ObsConfig }) {
  const box = useRef<HTMLDivElement>(null)
  const feed = useRef<Feed | null>(null)
  const n = useRef(0)
  const next = (): FeedRow => ({ ...SAMPLES[n.current % SAMPLES.length], id: `s${n.current++}`, t: Date.now() })
  const shown: ObsConfig = { ...cfg, lines: Math.min(cfg.lines, 4), fade: 0 }

  useEffect(() => {
    const f = createFeed(box.current as HTMLElement, shown)
    feed.current = f
    f.add([next(), next(), next()], false)
    return () => f.destroy()
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return
    feed.current?.setConfig(shown)
  }, [cfg])
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => feed.current?.add([next()]), 120)
    return () => clearTimeout(t)
  }, [cfg.anim, cfg.animMs, cfg.bubble])

  return (
    <div class="preview">
      <div class="preview-stage">
        <div ref={box} />
      </div>
      <button class="btn-soft preview-play" type="button" onClick={() => feed.current?.add([next()])}>
        Coba animasi
      </button>
    </div>
  )
}

export function ObsPage({ settings, onChange }: PageProps) {
  const c = settings.obs
  const set = (patch: Partial<ObsConfig>): void => onChange({ obs: { ...c, ...patch } })
  const [info] = usePoll(() => window.overlay.getOverlayInfo(), 1500, settings.overlayEnabled)
  const url = info?.urls[0]
  const usesAccent = c.bubble === 'gradient' || c.bubble === 'outline' || c.bubble === 'neon'

  return (
    <>
      <Group note={settings.overlayEnabled ? undefined : 'Nyalakan untuk mendapatkan alamat yang dipasang di OBS.'}>
        <Toggle label="Aktifkan overlay" value={settings.overlayEnabled} onChange={(overlayEnabled) => onChange({ overlayEnabled })} />
        {settings.overlayEnabled && url ? (
          <div class="set-row col">
            <ol class="steps">
              <li>Di OBS, tambah source Browser.</li>
              <li>Tempel alamat ini di kolom URL.</li>
              <li>Atur ukurannya, misalnya 500 × 700. Tampilannya diatur dari halaman ini.</li>
            </ol>
            <div class="btn-row">
              <CopyButton text={url} label="Salin alamat" primary />
              <button class="btn-soft" onClick={() => window.overlay.testOverlay()}>
                Kirim contoh ke OBS
              </button>
            </div>
          </div>
        ) : null}
        {settings.overlayEnabled ? <ServerStatus info={info} idle="Belum ada OBS yang terhubung" active={() => 'OBS terhubung'} /> : null}
      </Group>

      <Preview cfg={c} />

      <Group title="Bubble">
        <div class="set-row col">
          <div class="choices" role="group" aria-label="Gaya bubble">
            {BUBBLE_LABEL.map(([id, text]) => (
              <button key={id} type="button" class={`choice ${c.bubble === id ? 'on' : ''}`} aria-pressed={c.bubble === id} onClick={() => set({ bubble: id })}>
                {text}
              </button>
            ))}
          </div>
        </div>
        {usesAccent ? (
          <div class="set-row wrap">
            <span class="set-label">Warna</span>
            <div class="swatches">
              {ACCENTS.map((a) => (
                <button key={a} type="button" class={c.accent === a ? 'on' : ''} style={{ background: a }} aria-label={`Warna ${a}`} aria-pressed={c.accent === a} onClick={() => set({ accent: a })} />
              ))}
              <input type="color" value={c.accent} aria-label="Warna lain" title="Warna lain" onInput={(e) => set({ accent: e.currentTarget.value })} />
            </div>
          </div>
        ) : null}
        <Slider label="Panjang maksimal" value={c.maxWidth} min={30} max={100} step={5} show={(v) => `${v}% lebar`} onChange={(maxWidth) => set({ maxWidth })} />
        <Slider label="Baris teks maksimal" value={c.clamp} min={0} max={10} show={(v) => (v ? `${v} baris` : 'Tanpa batas')} onChange={(clamp) => set({ clamp })} />
        {c.bubble !== 'none' ? (
          <>
            <Slider label="Kepekatan" value={c.opacity} min={20} max={100} step={5} show={(v) => `${v}%`} onChange={(opacity) => set({ opacity })} />
            <Slider label="Lengkung sudut" value={c.radius} min={0} max={40} show={(v) => `${v} px`} onChange={(radius) => set({ radius })} />
          </>
        ) : null}
      </Group>

      <Group title="Animasi masuk" note={c.anim === 'none' ? 'Tanpa animasi, overlay paling ringan untuk komputer spesifikasi rendah.' : undefined}>
        <div class="set-row col">
          <div class="choices" role="group" aria-label="Animasi masuk">
            {ANIM_LABEL.map(([id, text]) => (
              <button key={id} type="button" class={`choice ${c.anim === id ? 'on' : ''}`} aria-pressed={c.anim === id} onClick={() => set({ anim: id })}>
                {text}
              </button>
            ))}
          </div>
        </div>
        {c.anim !== 'none' ? (
          <Slider label="Durasi" value={c.animMs} min={100} max={1500} step={50} show={(v) => `${(v / 1000).toLocaleString('id-ID')} detik`} onChange={(animMs) => set({ animMs })} />
        ) : null}
      </Group>

      <Group title="Posisi dan ukuran">
        <Segment label="Sisi" value={c.side} options={[['left', 'Kiri'], ['right', 'Kanan']]} onChange={(side) => set({ side })} />
        <Segment label="Mulai dari" value={c.align} options={[['bottom', 'Bawah'], ['top', 'Atas']]} onChange={(align) => set({ align })} />
        <Segment label="Letak nama" value={c.layout} options={[['stacked', 'Di atas'], ['inline', 'Sebaris']]} onChange={(layout) => set({ layout })} />
        <Slider label="Ukuran teks" value={c.size} min={12} max={60} show={(v) => `${v} px`} onChange={(size) => set({ size })} />
        <Slider label="Jarak antar komentar" value={c.gap} min={0} max={40} show={(v) => `${v} px`} onChange={(gap) => set({ gap })} />
        <Slider label="Jumlah komentar" value={c.lines} min={1} max={30} show={(v) => `Maks. ${v}`} onChange={(lines) => set({ lines })} />
        <Slider label="Hilang otomatis" value={c.fade} min={0} max={120} step={5} show={(v) => (v ? `${v} detik` : 'Tidak')} onChange={(fade) => set({ fade })} />
      </Group>

      <Group title="Yang ditampilkan" note="Semua komentar tampil tanpa penyaring kata. Jangan perlihatkan alamat overlay di siaran.">
        <Toggle label="Foto profil" value={c.avatar} onChange={(avatar) => set({ avatar })} />
        <Toggle label="Level dan badge team" value={c.badges} onChange={(badges) => set({ badges })} />
        <Toggle label="Komentar yang disematkan" value={c.pin} onChange={(pin) => set({ pin })} />
        <Toggle label="Gift" value={c.gift} onChange={(gift) => set({ gift })} />
        <Toggle label="Follow" value={c.follow} onChange={(follow) => set({ follow })} />
        <Toggle label="Share" value={c.share} onChange={(share) => set({ share })} />
        <Segment label="Penanda platform" value={c.tag} options={[['auto', 'Otomatis'], ['on', 'Selalu'], ['off', 'Mati']]} onChange={(tag) => set({ tag })} />
        {c.tag !== 'off' ? (
          <Segment label="Bentuk penanda" value={c.tagStyle} options={[['logo', 'Logo'], ['text', 'Singkatan']]} onChange={(tagStyle) => set({ tagStyle })} />
        ) : null}
      </Group>
    </>
  )
}
