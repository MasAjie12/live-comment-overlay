import { createFeed } from './overlay/feed.js'

const REPO = 'MasAjie12/live-comment-overlay'
const $$ = (q) => document.querySelectorAll(q)

/* Tombol unduh: arahkan langsung ke installer rilis terbaru. Kalau gagal, link di HTML tetap membuka halaman rilis. */
async function latest() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
  if (!res.ok) return
  const rel = await res.json()
  const file = rel.assets.find((a) => /^live-comment-overlay-setup-[\d.]+\.exe$/.test(a.name))
  if (!file) return
  const mb = Math.round(file.size / 1048576)
  const date = new Date(rel.published_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  for (const a of $$('[data-download]')) a.href = file.browser_download_url
  for (const p of $$('[data-meta]')) p.textContent = `Gratis. Versi ${rel.tag_name.replace(/^v/, '')}, ${mb} MB, dirilis ${date}.`
}
latest().catch(() => {})
if (/Android|iPhone|iPad/i.test(navigator.userAgent)) document.querySelector('[data-phone]').hidden = false

/* Demo overlay: mesin bubble yang sama dengan aplikasi */
const BUBBLES = { dark: 'Gelap', light: 'Terang', glass: 'Kaca', gradient: 'Gradasi', outline: 'Garis tepi', neon: 'Neon' }
const ANIMS = { pop: 'Pop up', bounce: 'Memantul', slide: 'Geser', rise: 'Naik', flip: 'Balik', fade: 'Memudar', none: 'Mati' }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const cfg = {
  bubble: 'dark', accent: '#7b4dff', opacity: 90, radius: 18, maxWidth: 94, clamp: 0, anim: calm ? 'none' : 'pop', animMs: 420,
  size: innerWidth < 860 ? 17 : 20, gap: 9, lines: 8, fade: 0, align: 'bottom', side: 'left', layout: 'stacked',
  avatar: true, badges: true, tag: 'on', tagStyle: 'logo', gift: true, follow: true, share: true
}
const feed = createFeed(document.getElementById('feed'), cfg)
let id = 0
const say = (platform, nick, text, more) => feed.add([{ id: ++id, t: Date.now(), kind: 'chat', platform, user: nick, nick, text, ...more }])

const SAMPLE = [
  ['tiktok', 'Rani', 'Halo kak, semangat live-nya!', { level: 12, team: 8 }],
  ['youtube', 'Galih Pratama', 'Akhirnya live lagi'],
  ['tiktok', 'Dewi Lestari', 'Senjata yang dipakai apa kak? Damage-nya sakit banget', { level: 27, team: 21 }],
  ['tiktok', 'Bagas', '', { kind: 'gift', paid: { kind: 'gift' }, text: 'mengirim Rose ×5' }],
  ['youtube', 'Nadia', 'Salam dari Makassar'],
  ['tiktok', 'Sari', 'main bareng dong kak', { level: 41, team: 34 }]
]
SAMPLE.forEach((s, i) => (calm || i < 2 ? say(...s) : setTimeout(() => say(...s), (i - 1) * 1100)))

function picker(box, names, key) {
  for (const value in names) {
    const label = document.createElement('label')
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: key, value, checked: cfg[key] === value })
    const text = document.createElement('span')
    text.textContent = names[value]
    label.className = 'pick'
    label.append(input, text)
    input.onchange = () => {
      cfg[key] = value
      feed.setConfig(cfg)
      if (key === 'anim') say('tiktok', 'Yoga', `Animasi: ${names[value]}`, { level: 3 })
    }
    box.append(label)
  }
}
picker(document.getElementById('bubble'), BUBBLES, 'bubble')
picker(document.getElementById('anim'), ANIMS, 'anim')

document.getElementById('try').onsubmit = (e) => {
  e.preventDefault()
  const box = document.getElementById('say')
  say('tiktok', 'Kamu', box.value.trim() || box.placeholder, { level: 33, team: 16 })
  box.value = ''
}
