/**
 * Daftar komentar ber-bubble. Dipakai apa adanya oleh overlay OBS, halaman HP, dan pratinjau di Pengaturan,
 * jadi yang terlihat di pratinjau sama dengan yang tampil di siaran. Isi komentar selalu dipasang lewat
 * textContent (tidak pernah innerHTML), dan gambar hanya dari alamat https.
 */

// Logo disederhanakan dari path publik (Simple Icons, 24x24). Nama dan logo platform milik pemiliknya masing-masing.
export const TIKTOK_PATH =
  'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z'
export const YOUTUBE_PATH =
  'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z'

export const TWITCH_PATH =
  'M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z'
export const KICK_PATH =
  'M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z'

/** Nama, singkatan, dan logo ([path, warna]) setiap platform. Logo TikTok tiga lapis, jadi digambar terpisah. */
export const PLATFORM = {
  tiktok: { name: 'TikTok', short: 'TT' },
  youtube: { name: 'YouTube', short: 'YT', logo: [YOUTUBE_PATH, '#ff0033'] },
  twitch: { name: 'Twitch', short: 'TW', logo: [TWITCH_PATH, '#a970ff'] },
  kick: { name: 'Kick', short: 'KC', logo: [KICK_PATH, '#53fc18'] }
}

/** Peran pengirim komentar di Twitch dan Kick */
export const ROLE = { host: 'Host', mod: 'Mod', vip: 'VIP', sub: 'Sub' }

/** Simbol notifikasi (garis, 24x24), dipakai juga di aplikasi */
export const ICONS = {
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C10 3 6 3 6 5.5 6 7 9 7 12 7zM12 7c2-4 6-4 6-1.5C18 7 15 7 12 7z',
  follow: 'M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20c0-3.6 2.9-6 6.5-6 1.6 0 3 .4 4.1 1.2M18 14v6M15 17h6',
  pin: 'M8.5 3.5h7l-1 6.5 3.5 4H6l3.5-4zM12 14v6.5',
  share: 'M13 5l8 7-8 7v-4c-5 0-8 1.5-10 5 .5-6 4-10 10-11z'
}

/** Rona warna (0-359) yang tetap untuk setiap pengguna */
export function hueOf(key) {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360
  return h
}

/** Kelompok warna badge level gifter (perkiraan, bukan warna resmi TikTok) */
export const levelTier = (n) => (n >= 40 ? 5 : n >= 30 ? 4 : n >= 20 ? 3 : n >= 10 ? 2 : 1)
export const teamTier = (n) => (n >= 30 ? 3 : n >= 15 ? 2 : 1)

export function paidLabel(p) {
  if (p.kind === 'member') return p.amount || 'Member baru'
  if (p.kind === 'gift') return p.amount ? 'Gift ' + p.amount : 'Gift'
  if (p.kind === 'sticker') return p.amount ? 'Sticker ' + p.amount : 'Sticker'
  return p.amount || 'Super Chat'
}

export const NOTICE_TEXT = { follow: 'mulai mengikuti', share: 'membagikan live' }
const isHttps = (u) => typeof u === 'string' && u.startsWith('https://')

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

function image(url, cls, alt, onFail) {
  const im = el('img', cls)
  im.alt = alt
  im.decoding = 'async'
  im.referrerPolicy = 'no-referrer'
  im.onerror = onFail
  im.src = url
  return im
}

const NS = 'http://www.w3.org/2000/svg'
function svgBox() {
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  return svg
}

function icon(name) {
  const wrap = el('span', 'nt-icon')
  const svg = svgBox()
  const p = document.createElementNS(NS, 'path')
  p.setAttribute('d', ICONS[name])
  svg.appendChild(p)
  wrap.appendChild(svg)
  return wrap
}

/** Gift, sticker, follow, dan share ditampilkan sebagai kartu notifikasi, bukan bubble komentar */
function noticeOf(r) {
  if (r.kind === 'follow' || r.kind === 'share') return { type: r.kind, text: NOTICE_TEXT[r.kind] }
  if (r.kind === 'gift') return { type: 'gift', text: r.text, image: r.image, n: r.count > 1 ? '×' + r.count : '' }
  const p = r.paid
  if (p && (p.kind === 'gift' || p.kind === 'sticker')) {
    const text = p.kind === 'sticker' ? 'mengirim Super Sticker' : p.amount || !r.text ? 'mengirim gift' : r.text
    return { type: 'gift', text, image: p.image, n: p.amount || '' }
  }
  return null
}

function buildNotice(r, n, tag) {
  const box = el('div', 'nt nt-' + n.type)
  if (n.type !== 'gift') box.appendChild(icon(n.type))
  if (tag) box.appendChild(tag)
  const text = el('span', 'nt-text')
  text.append(el('b', '', r.nick || ''), ' ', el('span', '', n.text))
  box.appendChild(text)
  if (n.type === 'gift') {
    const swap = () => im.replaceWith(icon('gift'))
    const im = isHttps(n.image) ? image(n.image, 'nt-img', '', swap) : icon('gift')
    box.appendChild(im)
    if (n.n) box.appendChild(el('b', 'nt-n', n.n))
  }
  return box
}

function logo(platform) {
  const svg = svgBox()
  const layers =
    PLATFORM[platform]?.logo
      ? [PLATFORM[platform].logo]
      : [
          [TIKTOK_PATH, '#25f4ee', 'translate(-0.8 -0.6)'],
          [TIKTOK_PATH, '#fe2c55', 'translate(0.8 0.6)'],
          [TIKTOK_PATH, '#ffffff', '']
        ]
  for (const [d, fill, move] of layers) {
    const p = document.createElementNS(NS, 'path')
    p.setAttribute('d', d)
    p.setAttribute('fill', fill)
    p.setAttribute('fill-rule', 'evenodd')
    if (move) p.setAttribute('transform', move)
    svg.appendChild(p)
  }
  return svg
}

function buildRow(r, cfg, showTag) {
  const notice = noticeOf(r)
  const row = el('div', 'o-row k-' + r.kind + (r.paid ? ' paid paid-' + r.paid.kind : '') + (notice ? ' o-notice o-' + notice.type : ''))
  row.style.setProperty('--hue', String(hueOf(r.user || r.nick || '')))

  if (cfg.avatar) {
    const ava = el('span', 'o-ava')
    const letter = el('b', '', Array.from(r.nick || '?')[0].toUpperCase())
    if (isHttps(r.avatar)) ava.appendChild(image(r.avatar, '', '', () => ava.replaceChildren(letter)))
    else ava.appendChild(letter)
    row.appendChild(ava)
  }

  let tag = null
  if (showTag) {
    const text = cfg.tagStyle !== 'logo'
    const mark = el('span', 'src src-' + r.platform + (text ? '' : ' src-logo'), text ? PLATFORM[r.platform]?.short : undefined)
    if (!text) mark.appendChild(logo(r.platform))
    tag = mark
    // Nomor live, bila ada beberapa live di platform yang sama
    if (r.no) {
      tag = el('span', 'src-pair')
      tag.append(mark, el('b', 'src-no', String(r.no)))
    }
  }
  if (notice) {
    row.appendChild(buildNotice(r, notice, tag))
    return row
  }

  const inner = el('div', 'o-in')
  const head = el('span', 'o-head')
  if (tag) head.appendChild(tag)
  if (cfg.badges && r.level) head.appendChild(el('span', 'lv lv-' + levelTier(r.level), String(r.level)))
  if (cfg.badges && ROLE[r.role]) head.appendChild(el('span', 'role role-' + r.role, ROLE[r.role]))
  if (cfg.badges && r.team) {
    const team = el('span', 'team team-' + teamTier(r.team))
    team.append(el('i'), String(r.team))
    head.appendChild(team)
  }
  head.appendChild(el('span', 'o-name', r.nick || ''))
  if (r.paid) head.appendChild(el('span', 'o-pill', paidLabel(r.paid)))
  inner.appendChild(head)

  const txt = el('span', 'o-txt')
  if (r.parts && r.parts.length) {
    for (const p of r.parts) {
      if (p.t !== 'emoji') txt.appendChild(document.createTextNode(String(p.v || '')))
      else if (isHttps(p.url)) {
        const im = image(p.url, 'emoji', p.alt || '', () => im.replaceWith(p.alt || ''))
        txt.appendChild(im)
      }
    }
  } else txt.textContent = r.text || ''
  inner.appendChild(txt)

  const bub = el('div', 'o-bub')
  bub.appendChild(inner)
  row.appendChild(bub)
  return row
}

/** Warna turunan dari aksen: pasangan gradasi (rona digeser) dan warna teks yang tetap terbaca di atasnya */
function accentVars(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  const second = [r * 0.55 + b * 0.35, g * 0.6, b * 0.7 + r * 0.3].map((v) => Math.round(Math.min(255, v)))
  return { a: `${r} ${g} ${b}`, b: second.join(' '), on: lum > 0.68 ? '#12141b' : '#ffffff' }
}

/**
 * @param root elemen pembungkus
 * @param cfg  ObsConfig (lihat src/shared/obs.ts)
 * @param decorate dipanggil untuk setiap baris yang dibuat (elemen, data), mis. untuk menambah tombol
 * @param fit  buang komentar lama yang tidak muat, supaya tidak ada yang tampil terpotong. Matikan bila daftarnya bisa digulir.
 */
export function createFeed(root, cfg, fit = true, decorate) {
  const list = el('div', 'lco-list')
  root.appendChild(list)
  let items = [] // { r, el }
  let pin = null
  let pinBox = null
  let seen = new Set()
  /** Asal komentar yang sedang tampil; penanda otomatis muncul bila lebih dari satu */
  let origins = new Set()
  const originOf = (r) => r.platform + (r.no || '')
  let push = null
  let timer = null

  const wanted = (r) => (r.kind === 'gift' || r.paid?.kind === 'gift' ? cfg.gift : r.kind === 'follow' ? cfg.follow : r.kind === 'share' ? cfg.share : true)
  const tagsOn = () => (cfg.tag === 'auto' ? origins.size > 1 : cfg.tag === 'on')
  const expired = (r) => cfg.fade > 0 && Date.now() - r.t >= cfg.fade * 1000

  function build(r, tags) {
    const row = buildRow(r, cfg, tags)
    decorate?.(row, r)
    return row
  }

  function drop(item) {
    if (cfg.anim === 'none') return item.el.remove()
    item.el.classList.add('out')
    setTimeout(() => item.el.remove(), 300)
  }

  function drawPin(animate) {
    pinBox?.remove()
    pinBox = null
    if (!pin || !cfg.pin) return
    const row = build(pin, tagsOn())
    row.classList.add('o-pin')
    row.querySelector('.o-head')?.prepend(icon('pin'))
    if (animate && cfg.anim !== 'none') row.classList.add('enter')
    pinBox = el('div', 'lco-pin')
    pinBox.appendChild(row)
    root.insertBefore(pinBox, list)
  }

  function setPin(row, animate = true) {
    pin = row || null
    drawPin(animate)
    trim()
  }

  function render() {
    drawPin(false)
    list.replaceChildren()
    const tags = tagsOn()
    for (const it of items) {
      it.el = build(it.r, tags)
      list.appendChild(it.el)
    }
  }

  function trim() {
    let keep = Math.min(items.length, cfg.lines)
    if (fit) {
      const css = getComputedStyle(root)
      const room = root.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - (pinBox ? pinBox.offsetHeight + cfg.gap : 0)
      let used = -cfg.gap
      let n = 0
      while (n < keep && (used += items[items.length - 1 - n].el.offsetHeight + cfg.gap) <= room) n++
      if (room > 0) keep = Math.max(1, n)
    }
    while (items.length > keep) drop(items.shift())
  }

  function sweep() {
    while (items.length && expired(items[0].r)) drop(items.shift())
  }

  /** Dorong daftar ke atas dengan halus saat komentar baru masuk di bawah */
  function slideUp(height) {
    const now = getComputedStyle(list).transform
    const rest = now === 'none' ? 0 : new DOMMatrixReadOnly(now).m42
    if (push) push.cancel()
    push = list.animate([{ transform: `translateY(${rest + height}px)` }, { transform: 'none' }], {
      duration: Math.min(cfg.animMs, 400),
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
    })
  }

  function setConfig(next) {
    cfg = next
    const c = accentVars(cfg.accent)
    root.className = [
      'lco', `b-${cfg.bubble}`, `a-${cfg.anim}`, cfg.side, cfg.align, cfg.layout, cfg.clamp > 0 ? 'clamped' : ''
    ].join(' ').trim()
    const vars = {
      '--fs': cfg.size + 'px', '--gap': cfg.gap + 'px', '--radius': cfg.radius + 'px', '--max': cfg.maxWidth + '%',
      '--a': String(cfg.opacity / 100), '--ms': cfg.animMs + 'ms', '--clamp': String(cfg.clamp),
      '--accent': c.a, '--accent2': c.b, '--on-accent': c.on
    }
    for (const k in vars) root.style.setProperty(k, vars[k])
    items = items.filter((it) => wanted(it.r) && !expired(it.r)).slice(-cfg.lines)
    render()
    if (items.length) trim()
    if (timer) clearInterval(timer)
    timer = cfg.fade > 0 ? setInterval(sweep, 500) : null
  }

  /** @returns jumlah baris yang benar-benar ditambahkan */
  function add(rows, animate = true) {
    const fresh = []
    for (const r of rows) {
      if (!r || seen.has(r.id)) continue
      seen.add(r.id)
      if (seen.size > 1000) seen.delete(seen.values().next().value)
      if (wanted(r) && !expired(r)) fresh.push({ r, el: null })
    }
    if (!fresh.length) return 0
    const total = fresh.length
    if (fresh.length > cfg.lines) fresh.splice(0, fresh.length - cfg.lines)
    const before = tagsOn()
    for (const it of fresh) origins.add(originOf(it.r))
    const tags = tagsOn()
    if (tags !== before) render()

    const move = animate && cfg.anim !== 'none'
    const frag = document.createDocumentFragment()
    for (const it of fresh) {
      it.el = build(it.r, tags)
      if (move) it.el.classList.add('enter')
      frag.appendChild(it.el)
    }
    const hadRows = items.length > 0
    list.appendChild(frag)
    if (move && hadRows && cfg.align === 'bottom') {
      slideUp(list.lastElementChild.getBoundingClientRect().bottom - fresh[0].el.getBoundingClientRect().top + cfg.gap)
    }
    items.push(...fresh)
    trim()
    return total
  }

  function clear(source) {
    items = items.filter((it) => {
      if (source && it.r.source !== source) return true
      it.el.remove()
      return false
    })
    origins = new Set(items.map((it) => originOf(it.r)))
  }

  function destroy() {
    if (timer) clearInterval(timer)
    root.replaceChildren()
  }

  setConfig(cfg)
  return { add, setPin, clear, setConfig, destroy }
}
