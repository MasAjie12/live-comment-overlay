import { useState } from 'preact/hooks'
import type { Diag, UpdateState } from '../../../shared/types'
import { LINKS, NAMES } from '../../../shared/links'
import { STATE_LABEL, fmt } from '../utils'
import type { PageProps } from './SettingsView'
import { CopyButton, Group, Toggle, usePoll } from './controls'

function updateText(u: UpdateState): string {
  if (u.message) return u.message
  switch (u.status) {
    case 'checking':
      return 'Memeriksa versi terbaru…'
    case 'latest':
      return 'Aplikasi ini sudah versi terbaru.'
    case 'available':
      return `Versi ${u.latest} siap diunduh (${Math.round((u.size ?? 0) / 1048576)} MB).`
    case 'downloading':
      return `Mengunduh… ${u.progress}%`
    case 'ready':
      return 'Sudah diunduh. Aplikasi akan tertutup sebentar lalu terbuka lagi dengan versi baru.'
    default:
      return 'Belum diperiksa.'
  }
}

/** Catatan rilis GitHub (Markdown) sebagai teks biasa yang rapi */
const plainNotes = (md: string): string =>
  md
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^[*-]\s+/gm, '• ')
    .trim()

export function UpdatePage({ settings: s, onChange, update: u }: PageProps) {
  if (!u) return null
  const api = window.overlay
  const busy = u.status === 'checking' || u.status === 'downloading' || u.status === 'installing'
  const isNew = u.latest && u.latest !== u.current && u.status !== 'latest'
  const notes = plainNotes(u.notes ?? '')
  return (
    <>
      <Group>
        <div class="set-row">
          <span class="set-label">Versi terpasang</span>
          <span class="value">{u.current}</span>
        </div>
        <div class="set-row col">
          <p class={u.status === 'error' ? 'err' : ''} role="status">
            {updateText(u)}
          </p>
          {u.status === 'downloading' ? <progress max={100} value={u.progress} /> : null}
          <div class="btn-row">
            {u.status === 'available' ? (
              <button class="btn-primary" onClick={() => void api.downloadUpdate()}>
                Unduh pembaruan
              </button>
            ) : u.status === 'ready' ? (
              <button class="btn-primary" onClick={() => void api.installUpdate()}>
                Pasang dan buka ulang
              </button>
            ) : (
              <button class="btn-soft" disabled={busy} onClick={() => void api.checkUpdate()}>
                Periksa pembaruan
              </button>
            )}
            <button class="btn-soft" onClick={() => void api.openExternal(LINKS.releases)}>
              Halaman rilis
            </button>
          </div>
        </div>
      </Group>
      {notes ? (
        <Group title={isNew ? `Yang baru di ${u.latest}` : 'Catatan versi ini'}>
          <div class="set-row notes">{notes}</div>
        </Group>
      ) : null}
      <Group note="Pembaruan diambil dari GitHub Releases resmi dan diperiksa keutuhannya sebelum dipasang. Tidak ada yang diunduh atau dipasang sebelum kamu menekan tombolnya.">
        <Toggle label="Periksa saat aplikasi dibuka" value={s.autoCheckUpdate} onChange={(autoCheckUpdate) => onChange({ autoCheckUpdate })} />
      </Group>
    </>
  )
}

const sumEmoji = (d: Diag): string =>
  Object.entries(d.emoji?.unknown ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k]) => `[${k}]`)
    .join(' ')

function TikTokDiag({ name, d }: { name: string; d: Diag }) {
  const c = d.chat
  const rows: [string, string][] = [
    ['Status', STATE_LABEL[d.state]],
    ['Data masuk dari TikTok', `${fmt(d.wsMessages)} paket`],
    ['Komentar diterima', fmt(c.received)],
    ['Komentar ditampilkan', fmt(c.shown)],
    ['Komentar ganda dibuang', fmt(c.duplicate)],
    ['Komentar kosong dari TikTok', fmt(c.empty)],
    ['Komentar gagal dibaca', fmt(c.undecoded)],
    ['Sambung ulang', `${d.reconnects} kali`]
  ]
  const unknown = sumEmoji(d)
  return (
      <Group
        title={name}
        note={
          d.state === 'connected' && !d.wsMessages
            ? 'Tersambung tetapi TikTok tidak mengirim data, biasanya karena dibatasi. Tunggu beberapa menit atau isi API key di Koneksi.'
            : 'TikTok tidak mengirim semua komentar ke aplikasi luar: sebagian ditahan oleh penyaring TikTok sendiri, terutama di live yang ramai. Komentar seperti itu tidak bisa ditampilkan.'
        }
      >
        {rows.map(([k, v]) => (
          <div class="set-row tight" key={k}>
            <span class="set-label">{k}</span>
            <span class="value">{v}</span>
          </div>
        ))}
        {unknown ? (
          <div class="set-row col tight">
            <span class="set-label">Emoji yang belum dikenal</span>
            <span class="value left">{unknown}</span>
          </div>
        ) : null}
        {d.lastError ? (
          <div class="set-row col tight">
            <span class="set-label">Catatan terakhir</span>
            <span class="value left">{d.lastError}</span>
          </div>
        ) : null}
        <div class="set-row">
          <span class="set-label">
            Laporan lengkap
            <small>Lampirkan saat melaporkan masalah</small>
          </span>
          <CopyButton text={JSON.stringify(d, null, 2)} />
        </div>
      </Group>
  )
}

export function DiagnosticsPage() {
  const [list] = usePoll(() => window.overlay.getDiag(), 2000)
  const [yt, setYt] = useState('')
  const [chat, setChat] = useState('')
  if (!list) return null
  return (
    <>
      {list.length ? (
        list.map((s) => <TikTokDiag key={s.id} name={`TikTok ${s.name}`} d={s.diag} />)
      ) : (
        <Group title="TikTok" note="Hubungkan ke live TikTok untuk melihat hitungan komentarnya.">{null}</Group>
      )}
      <Group title="YouTube" note="Hubungkan ke live YouTube dan tunggu 1-2 menit sebelum membuat laporan.">
        <div class="set-row">
          <span class="set-label">Laporan YouTube</span>
          {yt ? (
            <CopyButton text={yt} />
          ) : (
            <button class="btn-soft" onClick={() => void window.overlay.getYoutubeReport().then(setYt)}>
              Buat laporan
            </button>
          )}
        </div>
        {yt ? <textarea class="report" readOnly value={yt} aria-label="Laporan YouTube" /> : null}
      </Group>
      <Group title="Twitch dan Kick" note="Chat Kick dibaca lewat jalur tidak resmi, jadi bisa berhenti berfungsi bila Kick mengubah sistemnya.">
        <div class="set-row">
          <span class="set-label">Laporan Twitch dan Kick</span>
          {chat ? (
            <CopyButton text={chat} />
          ) : (
            <button class="btn-soft" onClick={() => void window.overlay.getChatReport().then(setChat)}>
              Buat laporan
            </button>
          )}
        </div>
        {chat ? <textarea class="report" readOnly value={chat} aria-label="Laporan Twitch dan Kick" /> : null}
      </Group>
    </>
  )
}

export function AboutPage({ update }: PageProps) {
  const open = (url: string) => () => void window.overlay.openExternal(url)
  return (
    <>
      <Group>
        <div class="set-row col">
          <p>Live Comment Overlay {update?.current} dibuat oleh {NAMES.tiktok}. Aplikasi ini gratis. Bila terbantu, kamu bisa mendukung pengembangannya.</p>
          <div class="btn-row">
            <button class="btn-primary" onClick={open(LINKS.donate)}>
              Donasi via SociaBuzz
            </button>
          </div>
        </div>
      </Group>
      <Group title="Komunitas">
        <button class="nav-row" onClick={open(LINKS.discord)}>
          <span class="nav-text">Discord</span>
        </button>
        <button class="nav-row" onClick={open(LINKS.tiktok)}>
          <span class="nav-text">TikTok {NAMES.tiktok}</span>
        </button>
      </Group>
    </>
  )
}
